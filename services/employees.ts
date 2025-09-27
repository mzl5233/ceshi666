export interface EmployeeDTO {
  id: string;
  username: string;
  role: '管理员' | '员工';
  status: '正常' | '已禁用';
}

export const listEmployees = async (): Promise<EmployeeDTO[]> => {
  const res = await fetch('/api/employees');
  if (!res.ok) throw new Error('Failed to load employees');
  const data = await res.json();
  return data.employees as EmployeeDTO[];
};

export const createEmployee = async (payload: { username: string; role: EmployeeDTO['role']; status: EmployeeDTO['status']; password?: string; }): Promise<EmployeeDTO> => {
  const res = await fetch('/api/employees', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Failed to create employee');
  const data = await res.json();
  return data.employee as EmployeeDTO;
};

export const updateEmployee = async (id: string, payload: { role?: EmployeeDTO['role']; status?: EmployeeDTO['status']; }): Promise<EmployeeDTO> => {
  const res = await fetch(`/api/employees/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Failed to update employee');
  const data = await res.json();
  return data.employee as EmployeeDTO;
};

export const setEmployeePassword = async (id: string, password: string): Promise<void> => {
  const res = await fetch(`/api/employees/${id}/password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  });
  if (!res.ok) throw new Error('Failed to set password');
};

export const deleteEmployee = async (id: string): Promise<void> => {
  const res = await fetch(`/api/employees/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete employee');
};


