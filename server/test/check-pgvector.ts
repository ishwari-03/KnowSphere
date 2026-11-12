import { db } from '../src/config/db';

async function checkPgVector() {
  try {
    const installed = await db.$queryRawUnsafe<any[]>('SELECT * FROM pg_extension WHERE extname = \'vector\'');
    console.log('INSTALLED_VECTOR:', JSON.stringify(installed));

    const available = await db.$queryRawUnsafe<any[]>('SELECT name, default_version, installed_version, comment FROM pg_available_extensions WHERE name = \'vector\'');
    console.log('AVAILABLE_VECTOR:', JSON.stringify(available));

    await db.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS vector;');
    const installedAfter = await db.$queryRawUnsafe<any[]>('SELECT extname, extversion FROM pg_extension WHERE extname = \'vector\'');
    console.log('INSTALLED_AFTER_CREATE:', JSON.stringify(installedAfter));
  } catch (error: any) {
    console.error('ERROR_CHECKING_PGVECTOR:', error.message);
  } finally {
    await db.$disconnect();
  }
}

checkPgVector();
