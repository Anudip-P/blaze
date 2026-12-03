import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  transpilePackages: ['@blaze/canvas', '@blaze/kanban', '@blaze/document', '@blaze/erd'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
