import type { AdminConsole, AdminConsoleOptions } from './AdminConsole';

// prod : pas de console dans le JS
export function createAdminConsole(options: AdminConsoleOptions): AdminConsole | null {
  void options;
  return null;
}
