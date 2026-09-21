// Vitest stub cho package "server-only".
// Trong production Next.js, package thật throw khi bị import từ Client Component;
// trong test node, chúng ta chỉ muốn no-op để helper server-only vẫn testable.
export {};
