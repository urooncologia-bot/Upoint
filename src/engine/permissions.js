export const ROLES = {
  MEDICO: 'medico',
  INFERMIERA: 'infermiera',
  MASTER: 'master',
};

export function getPermissions(profile) {
  const role = profile?.role || ROLES.MEDICO;

  return {
    role,
    canBook: true,
    canSeePatientNames: role === ROLES.INFERMIERA || role === ROLES.MASTER,
    canToggleRecipe: role === ROLES.INFERMIERA || role === ROLES.MASTER,
    canManageAllAppointments: role === ROLES.MASTER,
    canDeleteAppointment: (appointment) =>
      role === ROLES.MASTER || appointment.created_by === profile?.id,
    defaultTab: role === ROLES.MEDICO ? 'book' : 'agenda',
  };
}
