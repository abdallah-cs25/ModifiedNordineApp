const express = require('express');
const router = express.Router();
const db = require('../db');

const { authMiddleware, adminOnly } = require('./auth');

// Get all drivers (Admin only)
router.get('/drivers', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { search } = req.query;
        let query = `
            SELECT u.id, u.name, u.email, u.phone_number, u.is_active, u.commission_rate, u.created_at,
                   COUNT(d.id) as total_deliveries,
                   COUNT(CASE WHEN d.status = 'DELIVERED' THEN 1 END) as completed_deliveries,
                   COALESCE(SUM(CASE WHEN t.driver_id = u.id THEN t.commission_amount ELSE 0 END), 0) as total_earnings
            FROM users u
            LEFT JOIN deliveries d ON u.id = d.driver_id
            LEFT JOIN transactions t ON u.id = t.driver_id
            WHERE u.role = 'DRIVER'
        `;
        const params = [];

        if (search) {
            query += ` AND (u.name ILIKE $1 OR u.phone_number ILIKE $1)`;
            params.push(`%${search}%`);
        }

        query += ` GROUP BY u.id ORDER BY u.created_at DESC`;

        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error('Get drivers error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Create driver (Admin only)
const bcrypt = require('bcryptjs');
router.post('/drivers', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { name, email, password, phone_number, commission_rate = 10 } = req.body;

        const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
        if (existing.rows.length > 0) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);

        const result = await db.query(
            `INSERT INTO users (name, email, password_hash, phone_number, role, commission_rate, is_active)
             VALUES ($1, $2, $3, $4, 'DRIVER', $5, true) RETURNING id, name, email, phone_number, role, commission_rate, is_active`,
            [name, email, password_hash, phone_number, parseFloat(commission_rate)]
        );

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Create driver error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Toggle driver availability (Admin)
router.put('/drivers/:id/toggle', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.query(
            'UPDATE users SET is_active = NOT is_active WHERE id = $1 AND role = $2 RETURNING id, name, is_active',
            [id, 'DRIVER']
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Driver not found' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Toggle driver error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update driver commission rate (Admin)
router.put('/drivers/:id/commission', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const { commission_rate } = req.body;

        if (isNaN(commission_rate)) {
            return res.status(400).json({ error: 'commission_rate must be a number' });
        }

        const result = await db.query(
            'UPDATE users SET commission_rate = $1 WHERE id = $2 AND role = $3 RETURNING id, name, commission_rate',
            [parseFloat(commission_rate), id, 'DRIVER']
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Driver not found' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Update driver commission error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// Delivery Routes (mobile driver app)
// ─────────────────────────────────────────────────────────────────────────────

// Get available orders for drivers to accept
router.get('/available', async (req, res) => {
    try {
        const result = await db.query(`
      SELECT o.*, s.name as store_name, s.address as store_address, s.location_lat as store_lat, s.location_lng as store_lng
      FROM orders o 
      JOIN stores s ON o.store_id = s.id 
      WHERE o.status = 'READY_FOR_PICKUP' 
      AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id AND d.status != 'PENDING')
      ORDER BY o.created_at ASC
    `);
        res.json(result.rows);
    } catch (error) {
        console.error('Get available orders error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Accept delivery
router.post('/accept', authMiddleware, async (req, res) => {
    try {
        const { order_id } = req.body;
        const driver_id = req.user?.id;

        if (!driver_id) {
            return res.status(401).json({ error: 'Authentication required' });
        }

        // Check if order is still available
        const existingDelivery = await db.query(
            "SELECT * FROM deliveries WHERE order_id = $1 AND status IN ('ACCEPTED', 'PICKED_UP')",
            [order_id]
        );

        if (existingDelivery.rows.length > 0) {
            return res.status(400).json({ error: 'Order already taken by another driver' });
        }

        // Create delivery record
        const deliveryResult = await db.query(
            'INSERT INTO deliveries (order_id, driver_id, status) VALUES ($1, $2, $3) RETURNING *',
            [order_id, driver_id, 'ACCEPTED']
        );

        // Update order status
        await db.query('UPDATE orders SET status = $1 WHERE id = $2', ['OUT_FOR_DELIVERY', order_id]);

        res.status(201).json(deliveryResult.rows[0]);
    } catch (error) {
        console.error('Accept delivery error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update delivery status
router.put('/:id/status', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const result = await db.query(
            'UPDATE deliveries SET status = $1 WHERE id = $2 RETURNING *',
            [status, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Delivery not found' });
        }

        // If delivered, update order status and record transaction
        if (status === 'DELIVERED') {
            const delivery = result.rows[0];
            await db.query('UPDATE orders SET status = $1 WHERE id = $2', ['DELIVERED', delivery.order_id]);

            // Get order and commission details
            const orderResult = await db.query('SELECT * FROM orders WHERE id = $1', [delivery.order_id]);
            const commissionResult = await db.query('SELECT * FROM commissions WHERE order_id = $1', [delivery.order_id]);

            if (orderResult.rows.length > 0 && commissionResult.rows.length > 0) {
                const order = orderResult.rows[0];
                const commission = commissionResult.rows[0];

                // Record transaction
                await db.query(
                    'INSERT INTO transactions (driver_id, order_id, amount_collected, amount_paid_to_store, commission_amount) VALUES ($1, $2, $3, $4, $5)',
                    [delivery.driver_id, delivery.order_id, order.total_amount, order.total_amount - commission.amount, commission.amount]
                );
            }
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Update delivery status error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get driver's active deliveries
router.get('/driver/:driverId', async (req, res) => {
    try {
        const { driverId } = req.params;
        const result = await db.query(`
      SELECT d.*, o.total_amount, o.delivery_address, s.name as store_name, s.address as store_address
      FROM deliveries d 
      JOIN orders o ON d.order_id = o.id 
      JOIN stores s ON o.store_id = s.id
      WHERE d.driver_id = $1
      ORDER BY d.created_at DESC
    `, [driverId]);
        res.json(result.rows);
    } catch (error) {
        console.error('Get driver deliveries error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
