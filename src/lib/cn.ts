import { clsx, type ClassValue } from 'clsx'

export type { ClassValue }

/**
 * Class-name joiner (clsx). Accepts strings, arrays, objects and falsy values.
 *
 * Note: there is no tailwind-merge in this project, so conflicting utilities
 * are resolved by Tailwind's stylesheet order, not by argument order. Components
 * put `className` last and keep their own base classes conflict-free.
 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs)
}
