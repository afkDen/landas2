import { isOpenAt, type WeekTime } from '../modes/opening-hours';

// Check every minute so a break between two opening periods cannot be missed.
export function openForPassage(hours: string, departure: WeekTime, enterS: number, exitS: number) {
  if (!Number.isFinite(enterS) || !Number.isFinite(exitS) || exitS < enterS || exitS - enterS > 86400) return false;
  const end = Math.ceil(exitS / 60) + 5;
  for (let offset = Math.floor(enterS / 60); offset <= end; offset++) {
    const minute = departure.minute + offset;
    if (isOpenAt(hours, { day: (departure.day + Math.floor(minute / 1440)) % 7, minute: minute % 1440 }) !== true)
      return false;
  }
  return true;
}
