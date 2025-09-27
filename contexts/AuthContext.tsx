
import React, { createContext, useState, useEffect, useCallback } from 'react';
import { AuthContextType, User } from '../types';
import { performLogin } from '../utils/auth';

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [token, setToken] = useState<string | null>(null);
    const [isInitialized, setIsInitialized] = useState(false);

    useEffect(() => {
        try {
            const storedToken = localStorage.getItem('authToken');
            if (storedToken) {
                const decodedUser = JSON.parse(atob(storedToken));
                setUser({ username: decodedUser.username, role: decodedUser.role });
                setToken(storedToken);
            }
        } catch (error) {
            console.error("Failed to parse auth token from localStorage", error);
            localStorage.removeItem('authToken');
        } finally {
            setIsInitialized(true);
        }
    }, []);

    const login = useCallback(async (username: string, password: string) => {
        const { user: loggedInUser, token: newToken } = await performLogin(username, password);
        setUser(loggedInUser);
        setToken(newToken);
        localStorage.setItem('authToken', newToken);
    }, []);

    const logout = useCallback(() => {
        setUser(null);
        setToken(null);
        localStorage.removeItem('authToken');
    }, []);

    const value = {
        isAuthenticated: !!token,
        user,
        login,
        logout,
    };
    
    // 初始化期间显示轻量的全屏加载占位，避免空白屏或错误 UI 闪烁
    return (
        <AuthContext.Provider value={value}>
            {isInitialized ? (
                children
            ) : (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: 'rgba(241,245,249,0.8)'
                }}>
                    <div className="loader" />
                </div>
            )}
        </AuthContext.Provider>
    );
};
