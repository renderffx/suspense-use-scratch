import { Suspense, useState } from 'react';
import { useSledge } from '@sledge/react';
import { clearCache } from '@sledge/cache';

function fetchUser(id: number): Promise<{ name: string; email: string }> {
  const users: Record<number, { name: string; email: string }> = {
    1: { name: 'Alice', email: 'alice@example.com' },
    2: { name: 'Bob', email: 'bob@example.com' },
    3: { name: 'Charlie', email: 'charlie@example.com' },
  };

  return new Promise((resolve) => {
    setTimeout(() => resolve(users[id]), 1500);
  });
}

function UserProfile({ userId }: { userId: number }) {
  const user = useSledge(`user:${userId}`, () => fetchUser(userId));

  return (
    <div style={{ padding: 16, border: '1px solid #ddd', borderRadius: 8 }}>
      <h3>{user.name}</h3>
      <p>{user.email}</p>
    </div>
  );
}

export function BasicSuspense() {
  const [userId, setUserId] = useState(1);

  return (
    <div>
      <h2>Basic Suspense</h2>
      <p>Switch users to see Suspense fallback for 1.5s</p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[1, 2, 3].map((id) => (
          <button
            key={id}
            onClick={() => {
              clearCache(`user:${id}`);
              setUserId(id);
            }}
            style={{
              padding: '8px 16px',
              background: userId === id ? '#0066cc' : '#eee',
              color: userId === id ? 'white' : '#333',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
            }}
          >
            User {id}
          </button>
        ))}
      </div>

      <Suspense fallback={<div style={{ color: '#888' }}>Loading user...</div>}>
        <UserProfile userId={userId} />
      </Suspense>
    </div>
  );
}
