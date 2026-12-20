import { AdminConsole, type AdminConsoleOptions } from './AdminConsole';

export function createAdminConsole(options: AdminConsoleOptions): AdminConsole | null {
  return new AdminConsole(options);
}
