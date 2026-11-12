import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';
import fs from 'fs';
import path from 'path';

export const SUPABASE_BUCKET = env.SUPABASE_BUCKET || 'knowsphere-documents';

/**
 * Validates Supabase environment variables during backend startup
 */
export function validateSupabaseConfig(): boolean {
  const isConfigured = Boolean(
    env.SUPABASE_URL &&
    env.SUPABASE_SERVICE_ROLE_KEY &&
    !env.SUPABASE_URL.includes('your-project') &&
    !env.SUPABASE_SERVICE_ROLE_KEY.includes('your-supabase-service-role-key')
  );

  if (!isConfigured) {
    console.warn(
      '⚠️ [Supabase Storage Notice]: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured in .env. ' +
      'Operating with local private storage fallback until Supabase credentials are provided.'
    );
  } else {
    console.log(`✅ [Supabase Storage]: Configured with target private bucket: "${SUPABASE_BUCKET}"`);
  }

  return isConfigured;
}

// Global Supabase client instance (Backend only with Service Role key)
let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (supabaseInstance) {
    return supabaseInstance;
  }

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      supabaseInstance = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      return supabaseInstance;
    } catch (err) {
      console.error('Failed to initialize Supabase client:', err);
      return null;
    }
  }

  return null;
}

// Fallback local storage directory for offline development
const LOCAL_STORAGE_ROOT = path.resolve(process.cwd(), 'uploads', 'supabase_fallback');

/**
 * Ensures the private bucket exists in Supabase Storage.
 * Called during server initialization.
 */
export async function initializeSupabaseBucket(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { data: buckets, error: listError } = await supabase.storage.listBuckets();
    if (listError) {
      console.warn('Could not list Supabase storage buckets:', listError.message);
      return;
    }

    const bucketExists = buckets?.some((b) => b.name === SUPABASE_BUCKET);
    if (!bucketExists) {
      console.log(`Creating private Supabase bucket: ${SUPABASE_BUCKET}...`);
      const { error: createError } = await supabase.storage.createBucket(SUPABASE_BUCKET, {
        public: false, // Strict requirement: Must remain private
        fileSizeLimit: 10 * 1024 * 1024, // 10 MB limit
      });

      if (createError) {
        console.warn(`Could not create bucket ${SUPABASE_BUCKET}:`, createError.message);
      } else {
        console.log(`✅ Created private Supabase bucket: ${SUPABASE_BUCKET}`);
      }
    }
  } catch (err: any) {
    console.warn('Supabase bucket initialization error:', err?.message || err);
  }
}

/**
 * Uploads a document buffer to Supabase Storage.
 * Throws on failure to allow caller to rollback database operations.
 */
export async function uploadToSupabase(
  storagePath: string,
  buffer: Buffer,
  contentType: string
): Promise<{ path: string }> {
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(storagePath, buffer, {
        contentType,
        upsert: false,
      });

    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }

    return { path: data.path };
  }

  // Offline fallback to preserve developer workflow
  const fullLocalPath = path.join(LOCAL_STORAGE_ROOT, storagePath);
  await fs.promises.mkdir(path.dirname(fullLocalPath), { recursive: true });
  await fs.promises.writeFile(fullLocalPath, buffer);
  return { path: storagePath };
}

/**
 * Generates a temporary signed URL for viewing or downloading a private document.
 * Default expiration is 60 seconds.
 * Never creates public URLs.
 */
export async function createSignedUrl(
  storagePath: string,
  expiresInSeconds: number = 60,
  downloadFilename?: string
): Promise<string> {
  const supabase = getSupabaseClient();

  if (supabase) {
    const options: { download?: string | boolean } = {};
    if (downloadFilename) {
      options.download = downloadFilename;
    }

    const { data, error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds, options);

    if (error || !data?.signedUrl) {
      throw new Error(`Failed to generate signed URL: ${error?.message || 'Unknown error'}`);
    }

    return data.signedUrl;
  }

  // Offline mock signed token for local development
  return `/api/v1/documents/local-preview?path=${encodeURIComponent(storagePath)}&exp=${Date.now() + expiresInSeconds * 1000}`;
}

/**
 * Deletes a file from Supabase Storage.
 */
export async function deleteFromSupabase(storagePath: string): Promise<void> {
  const supabase = getSupabaseClient();

  if (supabase) {
    const { error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .remove([storagePath]);

    if (error) {
      console.error(`Failed to remove file ${storagePath} from Supabase:`, error.message);
      throw new Error(`Supabase Storage deletion failed: ${error.message}`);
    }
    return;
  }

  // Local fallback cleanup
  try {
    const fullLocalPath = path.join(LOCAL_STORAGE_ROOT, storagePath);
    if (fs.existsSync(fullLocalPath)) {
      await fs.promises.unlink(fullLocalPath);
    }
  } catch (err) {
    console.error(`Failed to delete local fallback file ${storagePath}:`, err);
  }
}

/**
 * Downloads the binary file buffer directly from Supabase Storage (backend stream).
 */
export async function downloadFromSupabase(storagePath: string): Promise<Buffer> {
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .download(storagePath);

    if (error || !data) {
      throw new Error(`Failed to download from Supabase Storage: ${error?.message || 'File not found'}`);
    }

    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  const fullLocalPath = path.join(LOCAL_STORAGE_ROOT, storagePath);
  if (!fs.existsSync(fullLocalPath)) {
    throw new Error('Document file not found in local fallback storage.');
  }
  return fs.promises.readFile(fullLocalPath);
}
