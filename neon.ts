import { defineConfig } from '@neon/config/v1';

export default defineConfig({
  auth: {
    enabled: true,
    appName: 'Campus Chat',
    allowLocalhost: true,
    trustedOrigins: ['https://athercom.vercel.app'],
    emailAndPassword: {
      enabled: true,
    },
    socialProviders: {
      google: true,
    },
  },
  dataApi: {
    authProvider: 'neon',
  },
  aiGateway: true,
  buckets: {
    'campus-attachments': { access: 'private' },
    'campus-public': { access: 'public_read' },
  },
  functions: {
    attachments: {
      name: 'attachment-processor',
      source: 'neon/functions/attachment-processor',
      runtime: 'nodejs24',
      env: {
        DATABASE_URL: {
          value: process.env.DATABASE_URL,
          required: 'default-branch',
        },
      },
    },
  },
  triggers: {
    'on-attachment-upload': {
      type: 'storage_object_created',
      function: 'attachments',
      bucket: 'campus-attachments',
      prefix: 'attachments/',
    },
  },
  preview: {
    realtime: {
      allowedOrigins: ['https://athercom.vercel.app', 'http://localhost:3000'],
    },
  },
});
