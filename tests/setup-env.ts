// Test environment. Uses a throwaway database (TEST_DATABASE_URL).
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/dunesday_test";
process.env.APP_URL = "http://localhost:3000";
process.env.PAYMENT_PROVIDER = "mock";
process.env.ALLOW_MOCK_PAYMENTS = "true";
process.env.PAYSTACK_SECRET_KEY = "sk_test_paystack_secret_for_tests";
process.env.FLUTTERWAVE_SECRET_KEY = "FLWSECK_TEST-flutterwave";
process.env.FLUTTERWAVE_WEBHOOK_HASH = "flw-webhook-hash-for-tests";
process.env.TICKET_SIGNING_SECRET = "ticket-signing-secret-for-tests-0123456789";
process.env.SESSION_SECRET = "session-secret-for-tests-0123456789abcdef";
process.env.ADMIN_PASSWORD = "admin-password-for-tests";
process.env.STAFF_PIN = "246810";
process.env.CRON_SECRET = "cron-secret-for-tests";
process.env.HOLD_MINUTES = "15";
process.env.MAX_PASSES_PER_ORDER = "4";
process.env.DB_POOL_MAX = "60";
