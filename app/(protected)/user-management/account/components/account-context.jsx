'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';

const AccountContext = createContext(undefined);

const useAccount = () => {
  const context = useContext(AccountContext);

  if (!context) {
    throw new Error('useAccount must be used within an AccountProvider');
  }

  return context;
};

const AccountProvider = ({ user: initialUser, children }) => {
  const [user, setUser] = useState(initialUser);

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  const updateUser = (updatedUser) => {
    setUser((previousUser) => ({
      ...previousUser,
      ...updatedUser,
    }));
  };

  return (
    <AccountContext.Provider value={{ user, updateUser }}>
      {children}
    </AccountContext.Provider>
  );
};

export { AccountProvider, useAccount };