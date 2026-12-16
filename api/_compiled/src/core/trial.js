                                             

const limits                                      = { Trial: 3 };
export const projectLimit = (plan            ) => limits[plan] ?? Infinity;

// Shared labels, with distinct destinations for local operations and secure accounts.
export const adminSections = [
  ['Overview', 'dashboard', '', 'overview'],
  ['Projects', 'folder', 'projects', 'projects'],
  ['Team', 'users', 'admin/employees', 'employees'],
  ['My Tasks', 'checkSquare', 'my-tasks', 'my-tasks'],
  ['Finance', 'receipt', 'finance/invoices', 'finance'],
  ['Reports', 'chart', 'reports/monthly', 'reports'],
  ['Integrations', 'link', 'integrations', 'integrations'],
  ['Settings', 'settings', 'admin/settings', 'settings'],
]         ;


//# sourceURL=src\core\trial.ts