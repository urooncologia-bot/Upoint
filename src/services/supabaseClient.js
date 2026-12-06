import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://cxeunwzelvjgwhdbjbji.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN4ZXVud3plbHZqZ3doZGJqYmppIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1MzgyNDEsImV4cCI6MjExMjExNDI0MX0.DXoaOOdfze8M06XJhBN-q5AtA987PE4ZPcufgo_XiTs';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function fetchActiveAppointments() {
  const { data, error } = await supabase
    .from('appointments_agenda_view')
    .select(
      'id, pathway_id, pathway_name, room_id, room_name, created_by, doctor_name, patient_display, patient_phone, start_at, end_at, status, missing_request, is_scheduled, nurse_note, can_edit_or_delete'
    )
    .neq('status', 'annullato')
    .order('start_at', { ascending: true });

  if (error) throw error;

  return (data || []).map((row) => ({
    id: row.id,
    pathwayId: row.pathway_id,
    pathwayName: row.pathway_name,
    roomId: row.room_id,
    roomName: row.room_name,
    createdBy: row.created_by,
    doctorName: row.doctor_name,
    patientDisplay: row.patient_display,
    patientPhone: row.patient_phone,
    start: row.start_at,
    end: row.end_at,
    status: row.status,
    missingRequest: row.missing_request,
    isScheduled: row.is_scheduled,
    nurseNote: row.nurse_note,
    canEditOrDelete: row.can_edit_or_delete,
  }));
}

export async function fetchDoctorReminders(userId) {
  const { data, error } = await supabase
    .from('appointments_agenda_view')
    .select('id, pathway_name, patient_display, start_at, missing_request, nurse_note')
    .eq('created_by', userId)
    .eq('is_scheduled', false)
    .neq('status', 'annullato')
    .or('missing_request.eq.true,nurse_note.not.is.null')
    .order('start_at', { ascending: true });

  if (error) throw error;
  return data || [];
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

export async function toggleMissingRequest(appointmentId, isMissing, note = '') {
  const { error } = await supabase.rpc('set_missing_request_flag', {
    p_appointment_id: appointmentId,
    p_missing: isMissing,
    p_note: note,
  });

  if (error) throw error;
}

export async function toggleScheduled(appointmentId, isScheduled) {
  const { error } = await supabase.rpc('set_scheduled_flag', {
    p_appointment_id: appointmentId,
    p_scheduled: isScheduled,
  });

  if (error) throw error;
}

export async function deleteAppointment(appointmentId) {
  const { error } = await supabase
    .from('appointments')
    .delete()
    .eq('id', appointmentId);

  if (error) throw error;
}
