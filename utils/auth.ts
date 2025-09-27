import { User } from '../types';

/**
 * 后端登录：将凭证发送到 /api/auth/login，由服务端校验环境变量。
 * 仅返回最小化用户信息与 token，前端不保存密码。
 */
export const performLogin = async (
    username: string,
    password: string
): Promise<{ user: User; token: string }> => {
    const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });

    if (!response.ok) {
        let msg = 'Login failed';
        try {
            const err = await response.json();
            msg = err?.error || msg;
        } catch (_) {}
        throw new Error(msg);
    }

    const data = await response.json();
    return { user: data.user as User, token: data.token as string };
};
