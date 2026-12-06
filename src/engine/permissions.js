export const ROLES = {
  MEDICO: 'medico',
  INFERMIERA: 'infermiera',
  MASTER: 'master',
};

export function getPermissions(profile) {
  const role = profile?.role || ROLES.MEDICO;

  return {
    role,
    canBook: role === ROLES.MEDICO || role === ROLES.MASTER,
    canSeePatientNames: role === ROLES.INFERMIERA || role === ROLES.MASTER,
    canFlagMissingRequest: role === ROLES.INFERMIERA || role === ROLES.MASTER,
    canWriteNurseNote: role === ROLES.INFERMIERA || role === ROLES.MASTER,
    canMarkScheduled: role === ROLES.INFERMIERA || role === ROLES.MASTER,
    canEditAppointment: (appointment) =>
      role === ROLES.MASTER || (role === ROLES.MEDICO && appointment.created_by === profile?.id),
    canDeleteAppointment: (appointment) =>
      role === ROLES.MASTER || (role === ROLES.MEDICO && appointment.created_by === profile?.id),
    defaultTab: role === ROLES.INFERMIERA ? 'agenda' : 'book',
  };
}
