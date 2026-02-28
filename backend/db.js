const { Pool } = require('pg');
require('dotenv').config();

// Create a PostgreSQL connection pool.
// Reads DATABASE_URL from the .env file.
// Format: postgres://USER:PASSWORD@HOST:PORT/DATABASE
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // Connection pool settings
    max: 20,                    // Max simultaneous connections
    idleTimeoutMillis: 30000,   // Close idle connections after 30s
    connectionTimeoutMillis: 5000, // Fail if can't connect in 5s
});

// Test connection on startup and log status
pool.connect((err, client, release) => {
    if (err) {
        console.error('❌ Database connection FAILED:', err.message);
        console.error('   ➜ Check your DATABASE_URL in backend/.env');
        console.error('   ➜ Ensure PostgreSQL is running and credentials are correct');
        // Exit so the problem is visible — do not silently fall back to mock data
        process.exit(1);
    } else {
        console.log('✅ PostgreSQL database connected successfully');
        release();
    }
});

// Handle pool-level errors (e.g., DB goes down after startup)
pool.on('error', (err) => {
    console.error('Unexpected database pool error:', err.message);
});

const db = {
    /**
     * Execute a SQL query with optional parameterized values.
     * @param {string} text  - SQL query string with $1, $2... placeholders
     * @param {Array}  params - Array of parameter values
     * @returns {Promise<{rows: any[]}>}
     */
    query: async (text, params) => {
        try {
            return await pool.query(text, params);
        } catch (error) {
            console.error('DB Query Error:', error.message);
            console.error('   Query:', text);
            console.error('   Params:', params);
            throw error; // Re-throw so route handlers return proper error responses
        }
    },

    // Expose pool for transactions if needed
    pool,
};

module.exports = db;
