/** The kind of visit that both booking dialogs save, and that the Telemedicine page looks for. */
export const VIDEO_VISIT = 'Telemedicine';

/** Older visits may say it in another way. */
export const isVideoVisit = (appointmentType: string | null | undefined): boolean =>
  /telemedicine|video|virtual/i.test(appointmentType ?? '');
