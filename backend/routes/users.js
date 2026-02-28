const express = require('express');
const bcrypt = require('bcryptjs');

const db = require('../db');

const router = express.Router();

const { authMiddleware, adminOnly } = require('./auth');

// Get all users (Admin only)
router.get('/', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { role, search, limit = 50, offset = 0 } = req.query;

        let query = 'SELECT id, name, email, phone_number, role, is_active, commission_rate, created_at FROM users WHERE 1=1';
        const params = [];
        let paramIndex = 1;

        if (role) {
            query += ` AND role = $${paramIndex}`;
            params.push(role);
            paramIndex++;
        }

        if (search) {
            query += ` AND (name ILIKE $${paramIndex} OR email ILIKE $${paramIndex})`;
            params.push(`%${search}%`);
            paramIndex++;
        }

        query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
        params.push(parseInt(limit), parseInt(offset));

        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Create user (Admin only)
router.post('/', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { name, email, password, phone_number, role, commission_rate } = req.body;

        // Check if user exists
        const existingUser = await db.query('SELECT * FROM users WHERE email = $1', [email]);
        if (existingUser.rows.length > 0) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);

        // Insert user
        const result = await db.query(
            'INSERT INTO users (name, email, password_hash, phone_number, role, commission_rate) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, name, email, role, commission_rate',
            [name, email, password_hash, phone_number, role, commission_rate || (role === 'DRIVER' ? 10.00 : null)]
        );

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Create user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get user by ID
router.get('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.query(
            'SELECT id, name, email, phone_number, role, is_active, commission_rate, created_at FROM users WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update user
router.put('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, phone_number, role, is_active, commission_rate } = req.body;

        const result = await db.query(
            `UPDATE users SET name = COALESCE($1, name), phone_number = COALESCE($2, phone_number), 
       role = COALESCE($3, role), is_active = COALESCE($4, is_active), commission_rate = COALESCE($5, commission_rate)
       WHERE id = $6 RETURNING id, name, email, phone_number, role, is_active, commission_rate`,
            [name, phone_number, role, is_active, commission_rate, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update user password (Admin only)
router.put('/:id/password', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { id } = req.params;
        const { new_password } = req.body;

        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(new_password, salt);

        await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [password_hash, id]);

        res.json({ message: 'Password updated successfully' });
    } catch (error) {
        console.error('Update password error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete user (Admin only)
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.query('DELETE FROM users WHERE id = $1 RETURNING id, name, email', [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({ message: 'User deleted', user: result.rows[0] });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get user statistics
router.get('/stats/overview', authMiddleware, adminOnly, async (req, res) => {
    try {
        const result = await db.query(`
            SELECT 
                COUNT(*) as total,
                COUNT(CASE WHEN role = 'CUSTOMER' THEN 1 END) as customers,
                COUNT(CASE WHEN role = 'DRIVER' THEN 1 END) as drivers,
                COUNT(CASE WHEN role = 'SELLER' THEN 1 END) as sellers,
                COUNT(CASE WHEN created_at >= CURRENT_DATE THEN 1 END) as today
            FROM users
        `);

        const row = result.rows[0];
        res.json({
            total: parseInt(row.total),
            customers: parseInt(row.customers),
            drivers: parseInt(row.drivers),
            sellers: parseInt(row.sellers),
            today: parseInt(row.today)
        });
    } catch (error) {
        console.error('Get user stats error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
