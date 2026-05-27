import { useSledge } from '../lib/sledge-hooks';

interface User {
  id: number;
  name: string;
  email: string;
}

let fetchCount = 0;

export function fetchUser(id: number): Promise<User> {
  return new Promise((resolve) => {
    const callId = ++fetchCount;
    setTimeout(() => {
      resolve({
        id,
        name: `Alice ${callId}`,
        email: `alice${callId}@example.com`,
      });
    }, 2000);
  });
}

export function UserProfile({ id }: { id: number }) {
  const user = useSledge(`user:${id}`, () => fetchUser(id));

  return (
    <div style={{ padding: 16, border: '1px solid #ddd', borderRadius: 8 }}>
      <h3>{user.name}</h3>
      <p style={{ color: '#666' }}>{user.email}</p>
      <p style={{ fontSize: 12, color: '#999' }}>ID: {user.id}</p>
    </div>
  );
}
