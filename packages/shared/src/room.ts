import { z } from 'zod';

/** Room lifecycle states (DESIGN.md §4). */
export const ROOM_STATUSES = ['LOBBY', 'IN_PROGRESS', 'FINISHED'] as const;
export const roomStatusSchema = z.enum(ROOM_STATUSES);
export type RoomStatus = z.infer<typeof roomStatusSchema>;

/** Room codes: 6 chars from an alphabet without 0/O/1/I (DESIGN.md §8). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const roomCodeSchema = z
  .string()
  .length(ROOM_CODE_LENGTH)
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]+$`));
