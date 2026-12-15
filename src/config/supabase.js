const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

function isPlaceholder(value) {
  return !value || value.includes('your-project-id') || value.includes('your-supabase-');
}

function isSupabaseConfigured() {
  return (
    !isPlaceholder(supabaseUrl) &&
    !isPlaceholder(supabaseAnonKey) &&
    !isPlaceholder(supabaseServiceRoleKey)
  );
}

let supabaseAnon = null;
let supabaseAdmin = null;

if (isSupabaseConfigured()) {
  supabaseAnon = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

module.exports = {
  supabaseAnon,
  supabaseAdmin,
  isSupabaseConfigured,
  BUCKET_NAME: 'document',
  DOCUMENTS_TABLE: 'documents',
};
