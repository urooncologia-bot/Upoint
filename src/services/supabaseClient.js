import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function fetchActiveAppointments() {
  const { data, error } = await supabase
    .from('appointments_agenda_view')
    .select('id, pathway_id, room_id, start_at, end_at, status')
    .neq('status', 'annullato');

  if (error) throw error;

  // Normalizza i campi nel formato atteso dal motore locale
  return (data || []).map((row) => ({
    id: row.id,
    pathwayId: row.pathway_id,
    roomId: row.room_id,
    start: row.start_at,
    end: row.end_at,
    status: row.status,
  }));
}

export async function createAppointment({
  pathway,
  patientName,
  birthDate,
  slot,
  date,
  isForced24h,
  userId,
}) {
  const startAt = slot
    ? slot.start.toISOString()
    : new Date(date.getFullYear(), date.getMonth(), date.getDate(), 8, 0).toISOString();

  const endAt = slot
    ? slot.end.toISOString()
    : new Date(new Date(startAt).getTime() + pathway.slotMinutes * 60 * 1000).toISOString();

  const { error } = await supabase.from('appointments').insert({
    pathway_id: pathway.id,
    room_id: pathway.roomId,
    created_by: userId,
    patient_name: birthDate ? `${patientName} (${birthDate})` : patientName,
    mode: pathway.mode,
    start_at: startAt,
    end_at: endAt,
    status: isForced24h ? 'confermato' : 'programmato',
  });

  if (error) throw error;
}
