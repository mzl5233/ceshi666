import { useState, useEffect } from 'react';

/**
 * A custom hook that persists state to localStorage.
 * It behaves like useState but automatically saves the state to localStorage
 * whenever it changes and initializes from localStorage on mount.
 * @param key The key to use for storing the value in localStorage.
 * @param initialValue The initial value to use if nothing is stored. Can be a value or a function that returns a value.
 * @returns A stateful value, and a function to update it.
 */
function usePersistentState<T>(key: string, initialValue: T | (() => T)): [T, React.Dispatch<React.SetStateAction<T>>] {
    const [state, setState] = useState<T>(() => {
        try {
            const storedValue = localStorage.getItem(key);
            if (storedValue) {
                return JSON.parse(storedValue);
            }
        } catch (error) {
            console.error(`Error reading localStorage key “${key}”:`, error);
        }
        
        // If initialValue is a function, call it to get the initial state
        if (typeof initialValue === 'function') {
            return (initialValue as () => T)();
        }
        return initialValue;
    });

    useEffect(() => {
        try {
            localStorage.setItem(key, JSON.stringify(state));
        } catch (error) {
            console.error(`Error setting localStorage key “${key}”:`, error);
        }
    }, [key, state]);

    return [state, setState];
}

export default usePersistentState;
