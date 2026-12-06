import { supabase } from './supabaseClient';

export async function loginWithUsername(identifier, password) {
  const cleanInput = identifier.trim().toLowerCase();
  let emailToUse = cleanInput;

  // Se l'utente non ha inserito '@', risale all'email tramite lo username
  if (!cleanInput.includes('@')) {
    const { data: foundEmail, error: rpcError } = await supabase.rpc(
      'get_email_by_username',
      { p_username: cleanInput }
    );

    if (rpcError || !foundEmail) {
      throw new Error('Username non trovato.');
    }
    emailToUse = foundEmail;
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailToUse,
    password,
  });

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
