'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { getAuthClient } from '../../firebase/firebaseClient';

/** Current Firebase user. With `required`, signed-out visitors go to /signin. */
export function useAuthUser({ required = false }: { required?: boolean } = {}) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(getAuthClient(), (u) => {
      setUser(u);
      setChecked(true);
      if (!u && required) router.replace('/signin');
    });
    return () => unsub();
  }, [router, required]);

  return { user, checked };
}
