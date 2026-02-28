const express = require('express');
const db = require('../db');
const { authMiddleware, adminOnly, managerOrAbove } = require('./auth');

const router = express.Router();

// Get all commissions (Admin/Manager)
router.get('/', authMiddleware, managerOrAbove, async (req, res) => {
    try {
        const { store_id, status, limit = 50, offset = 0 } = req.query;

        let query = `
            SELECT c.*, s.name as store_name, o.total_amount as order_total
            FROM commissions c
            JOIN stores s ON c.store_id = s.id
            JOIN orders o ON c.order_id = o.id
            WHERE 1=1
        `;
        const params = [];
        let paramIndex = 1;

        if (req.user.role === 'SELLER') {
            // Sellers only see their commissions (commissions they owe or are owed?)
            // Usually commissions are what store pays to platform.
            // So seller wants to see what they have paid or need to pay.
            query += ` AND s.owner_id = $${paramIndex}`;
            params.push(req.user.id);
            paramIndex++;
        }

        if (store_id) {
            query += ` AND c.store_id = $${paramIndex}`;
            params.push(store_id);
            paramIndex++;
        }

        if (status) {
            query += ` AND c.status = $${paramIndex}`;
            params.push(status);
            paramIndex++;
        }

        query += ` ORDER BY c.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
        params.push(parseInt(limit), parseInt(offset));

        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error('Get commissions error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Mark commission as collected/paid (Admin only)
router.post('/:id/collect', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;

        const result = await db.query(
            "UPDATE commissions SET status = 'PAID' WHERE id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Commission not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Collect commission error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get commission statistics
router.get('/stats', authMiddleware, managerOrAbove, async (req, res) => {
    try {
        // Total Unpaid, Total Paid, Total Commissions
        let query = `
            SELECT 
                COUNT(*) as count,
                SUM(amount) as total_amount,
                SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END) as pending_amount,
                SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END) as paid_amount
            FROM commissions c
            JOIN stores s ON c.store_id = s.id
        `;
        const params = [];

        if (req.user.role === 'SELLER') {
            query += ' WHERE s.owner_id = $1';
            params.push(req.user.id);
        }

        const result = await db.query(query, params);
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Get commission stats error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Mark ALL pending commissions for a specific store as collected (Admin only)
router.post('/store/:storeId/collect-all', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { storeId } = req.params;

        const result = await db.query(
            `UPDATE commissions SET status = 'PAID' 
             WHERE store_id = $1 AND status = 'PENDING' 
             RETURNING *`,
            [storeId]
        );

        res.json({
            message: `Marked ${result.rows.length} commission(s) as collected`,
            updated: result.rows.length,
            store_id: storeId
        });
    } catch (error) {
        console.error('Collect all commissions error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update commission rate for a store (Admin only)
router.put('/store/:storeId/rate', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { storeId } = req.params;
        const { commission_rate } = req.body;

        if (commission_rate === undefined || isNaN(commission_rate)) {
            return res.status(400).json({ error: 'commission_rate must be a valid number' });
        }

        const result = await db.query(
            'UPDATE stores SET commission_rate = $1 WHERE id = $2 RETURNING id, name, commission_rate',
            [parseFloat(commission_rate), storeId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Store not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Update commission rate error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get commission summary per store (for Admin commissions page)
router.get('/by-store', authMiddleware, adminOnly, async (req, res) => {
    try {
        const result = await db.query(`
            SELECT 
                s.id as store_id,
                s.name as store_name,
                s.commission_rate,
                u.name as owner_name,
                COALESCE(SUM(CASE WHEN c.status = 'PENDING' THEN c.amount ELSE 0 END), 0) as pending_amount,
                COALESCE(SUM(CASE WHEN c.status IN ('PAID', 'SETTLED') THEN c.amount ELSE 0 END), 0) as collected_amount,
                COALESCE(SUM(c.amount), 0) as total_amount,
                COUNT(CASE WHEN c.status = 'PENDING' THEN 1 END) as pending_count
            FROM stores s
            LEFT JOIN commissions c ON s.id = c.store_id
            LEFT JOIN users u ON s.owner_id = u.id
            GROUP BY s.id, s.name, s.commission_rate, u.name
            ORDER BY pending_amount DESC
        `);
        res.json(result.rows);
    } catch (error) {
        console.error('Get commissions by store error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;

