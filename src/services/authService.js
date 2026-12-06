import { supabase } from './supabaseClient';

const INTERNAL_DOMAIN = '@upoint.reparto.local';

export async function loginWithUsername(username, password) {
  const cleanUser = username.trim().toLowerCase();
  const email = cleanUser.includes('@') ? cleanUser : `${cleanUser}${INTERNAL_DOMAIN}`;

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;

  return fetchUserProfile(data.user.id);
}

export async function logout() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function fetchUserProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, full_name, role, enabled_pathways')
    .eq('id', userId)
    .single();

  if (error) throw error;
  return data;
}

export async function getCurrentSessionProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return null;
  return fetchUserProfile(session.user.id);
}
