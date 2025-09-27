import React, { useState, useEffect } from 'react';
import Modal from '../components/Modal';
import { Employee, EmployeeRole, EmployeeStatus } from '../types';
import PlusIcon from '../components/icons/PlusIcon';
import SyncIcon from '../components/icons/SyncIcon';
import { listEmployees, createEmployee, updateEmployee, deleteEmployee, setEmployeePassword, EmployeeDTO } from '../services/employees';

// 出于安全考虑，移除硬编码账号。演示用途：初始为空，由后端接口 /api/employees 提供。
const initialEmployees: Employee[] = [];

const RoleChip: React.FC<{ role: EmployeeRole }> = ({ role }) => {
    const style = role === '管理员' 
        ? 'bg-red-100 text-red-700' 
        : 'bg-blue-100 text-blue-700';
    return <span className={`px-2 py-1 text-xs font-semibold rounded-full ${style}`}>{role}</span>;
};

const StatusChip: React.FC<{ status: EmployeeStatus }> = ({ status }) => {
    const style = status === '正常' 
        ? 'bg-green-100 text-green-700' 
        : 'bg-slate-100 text-slate-600';
    return <span className={`px-2 py-1 text-xs font-semibold rounded-full ${style}`}>{status}</span>;
};


const ConfirmDeleteModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    username: string;
}> = ({ isOpen, onClose, onConfirm, username }) => {
    const modalFooter = (
        <>
            <button type="button" className="px-4 py-2 text-sm font-semibold rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200" onClick={onClose}>取消</button>
            <button type="button" className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700" onClick={onConfirm}>删除</button>
        </>
    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="确认删除"
            size="sm"
            footer={modalFooter}
        >
            <p className="text-slate-600">
                您确定要删除用户 <span className="font-semibold">{username}</span> 吗？此操作无法撤销。
            </p>
        </Modal>
    );
}

const EmployeeManagementPage: React.FC = () => {
    // 员工数据改为后端加载
    const [employees, setEmployees] = useState<Employee[]>(initialEmployees);
    const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
    const [formData, setFormData] = useState({ username: '', password: '', role: '员工' as EmployeeRole });
    const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null);
    const [loading, setLoading] = useState(false);

    const isEditing = selectedEmployee !== null;

    useEffect(() => {
        if (selectedEmployee) {
            setFormData({
                username: selectedEmployee.username,
                password: '', // Clear password for security
                role: selectedEmployee.role,
            });
        } else {
            // Reset form for adding new user
            setFormData({ username: '', password: '', role: '员工' });
        }
    }, [selectedEmployee]);

    const handleSelectEmployee = (employee: Employee) => {
        setSelectedEmployee(employee);
    };
    
    const handleAddNewClick = () => {
        setSelectedEmployee(null);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            if (isEditing && selectedEmployee) {
                // 更新角色/状态
                const updated = await updateEmployee(selectedEmployee.id, { role: formData.role, status: selectedEmployee.status });
                // 如输入了新密码，单独调用设置密码
                if (formData.password) {
                    await setEmployeePassword(selectedEmployee.id, formData.password);
                }
                setEmployees(prev => prev.map(e => e.id === updated.id ? { ...e, role: updated.role } : e));
            } else {
                // 创建员工
                const created = await createEmployee({ username: formData.username, role: formData.role, status: '正常', password: formData.password });
                setEmployees(prev => [...prev, { id: created.id, username: created.username, role: created.role, status: created.status } as Employee]);
            }
            setSelectedEmployee(null);
            setFormData({ username: '', password: '', role: '员工' });
        } catch (err) {
            alert((err as Error).message || '保存失败');
        } finally {
            setLoading(false);
        }
    };
    
    const handleDeleteClick = (employee: Employee) => {
        setEmployeeToDelete(employee);
    };

    const confirmDelete = async () => {
        if (!employeeToDelete) return;
        setLoading(true);
        try {
            await deleteEmployee(employeeToDelete.id);
            setEmployees(prev => prev.filter(e => e.id !== employeeToDelete.id));
            setEmployeeToDelete(null);
        } catch (err) {
            alert((err as Error).message || '删除失败');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // 首次加载员工列表
        (async () => {
            try {
                setLoading(true);
                const list = await listEmployees();
                setEmployees(list as unknown as Employee[]);
            } catch (err) {
                console.error('加载员工失败', err);
            } finally {
                setLoading(false);
            }
        })();
    }, []);


    return (
        <div>
            <div className="p-8">
                <div className="flex justify-between items-center mb-6">
                    <div></div>
                    <div className="flex items-center gap-2">
                        <button className="flex items-center gap-2 py-2 px-4 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50">
                            <SyncIcon className="w-4 h-4" />
                            <span>{loading ? '加载中...' : '同步数据'}</span>
                        </button>
                        <button 
                            onClick={handleAddNewClick}
                            className="flex items-center justify-center bg-blue-600 text-white font-semibold py-2 px-4 rounded-lg shadow-md hover:bg-blue-700 transition-colors duration-300">
                            <PlusIcon className="w-5 h-5 mr-2" />
                            添加账号
                        </button>
                    </div>
                </div>
                
                <div className="flex flex-col lg:flex-row gap-8">
                    {/* Left side: Table */}
                    <div className="flex-1 bg-white rounded-lg shadow-md overflow-hidden">
                        <div className="p-6">
                            <h3 className="text-lg font-bold text-slate-800">账号列表</h3>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="border-b-2 border-slate-100 bg-slate-50">
                                    <tr>
                                        <th className="px-6 py-4 text-sm font-semibold text-slate-600 uppercase tracking-wider">用户名</th>
                                        <th className="px-6 py-4 text-sm font-semibold text-slate-600 uppercase tracking-wider">角色</th>
                                        <th className="px-6 py-4 text-sm font-semibold text-slate-600 uppercase tracking-wider">状态</th>
                                        <th className="px-6 py-4 text-sm font-semibold text-slate-600 uppercase tracking-wider">操作</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {employees.map(emp => (
                                        <tr key={emp.id}>
                                            <td className="px-6 py-4 whitespace-nowrap text-slate-800 font-medium">{emp.username}</td>
                                            <td className="px-6 py-4 whitespace-nowrap"><RoleChip role={emp.role} /></td>
                                            <td className="px-6 py-4 whitespace-nowrap"><StatusChip status={emp.status} /></td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                                                <a href="#" onClick={(e) => { e.preventDefault(); handleSelectEmployee(emp); }} className="text-blue-600 hover:text-blue-800">编辑</a>
                                                {emp.role !== '管理员' && (
                                                    <a href="#" onClick={(e) => { e.preventDefault(); handleDeleteClick(emp); }} className="text-red-600 hover:text-red-800 ml-4">删除</a>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Right side: Form */}
                    <div className="lg:w-1/3">
                        <div className="bg-white rounded-lg shadow-md p-6">
                            <h3 className="text-lg font-bold text-slate-800 mb-6">{isEditing ? '编辑账号' : '添加新账号'}</h3>
                            <form onSubmit={handleSubmit} className="space-y-5">
                                <div>
                                    <label className="block text-sm font-semibold text-slate-600 mb-1">用户名</label>
                                    <input 
                                        type="text" 
                                        name="username"
                                        value={formData.username}
                                        onChange={handleChange}
                                        placeholder="例如: new_employee"
                                        className="w-full p-2 border border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500 disabled:bg-slate-100" 
                                        required
                                        disabled={isEditing}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-slate-600 mb-1">密码</label>
                                    <input 
                                        type="password" 
                                        name="password"
                                        value={formData.password}
                                        onChange={handleChange}
                                        className="w-full p-2 border border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500" 
                                        required={!isEditing}
                                        placeholder={isEditing ? '输入新密码以修改' : ''}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-slate-600 mb-1">角色</label>
                                    <select 
                                        name="role"
                                        value={formData.role}
                                        onChange={handleChange}
                                        className="w-full p-2 border border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500 bg-white"
                                    >
                                        <option>员工</option>
                                        <option>管理员</option>
                                    </select>
                                </div>
                                <div className="pt-2">
                                     <button type="submit" className="w-full py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors">
                                        {isEditing ? '确认修改' : '确认添加'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            </div>
            <ConfirmDeleteModal 
                isOpen={!!employeeToDelete}
                onClose={() => setEmployeeToDelete(null)}
                onConfirm={confirmDelete}
                username={employeeToDelete?.username || ''}
            />
        </div>
    );
};

export default EmployeeManagementPage;