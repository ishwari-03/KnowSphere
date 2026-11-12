import app from './app';
import { env } from './config/env';
import { db } from './config/db';
import { validateSupabaseConfig, initializeSupabaseBucket } from './config/supabase';

const PORT = parseInt(env.PORT, 10) || 5000;

async function bootstrap() {
  try {
    await db.$connect();
    console.log('✅ Connected to database via Prisma.');

    validateSupabaseConfig();
    await initializeSupabaseBucket();

    app.listen(PORT, () => {
      console.log(`🚀 KnowSphere Server running on port ${PORT}`);
      console.log(`📡 Health Check: http://localhost:${PORT}/api/v1/health`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

bootstrap();
