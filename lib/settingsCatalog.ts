export type SettingsItem = {
  title: string;
  description: string;
  keywords?: string;
  available?: boolean;
};

export type SettingsSection = {
  id: string;
  title: string;
  description: string;
  items: SettingsItem[];
};

export const settingsSections: SettingsSection[] = [
  {
    id: 'account',
    title: 'Account',
    description: 'Your profile and account information.',
    items: [
      {
        title: 'Edit profile',
        description: 'Update your name, username, bio, and photo.',
        keywords: 'identity avatar picture',
        available: true,
      },
      {
        title: 'Account information',
        description: 'View your email, verification, and account creation date.',
        available: true,
      },
    ],
  },
  {
    id: 'security',
    title: 'Security & login',
    description: 'Manage your sign-in details and active session.',
    items: [
      {
        title: 'Change password',
        description: 'Set a new password for your Lumo account.',
        available: true,
      },
      {
        title: 'Change email',
        description: 'Update your email address with verification.',
        available: true,
      },
      {
        title: 'Email verification',
        description: 'Check whether your current email is verified.',
        available: true,
      },
      {
        title: 'Devices and login activity',
        description: 'Device history and remote session management are not available.',
        available: false,
      },
      {
        title: 'Two-factor authentication',
        description: 'This authentication flow is not configured for Lumo.',
        available: false,
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy',
    description: 'Control profile discovery and who can interact with you.',
    items: [
      {
        title: 'Private account and follow requests',
        description: 'Requires persistent privacy settings and follow-request enforcement.',
      },
      {
        title: 'Direct messages and read receipts',
        description: 'Per-user message permissions and receipt controls are not configured.',
      },
      {
        title: 'Mentions, tags, and story replies',
        description: 'These permissions are not currently enforced by the app.',
      },
      {
        title: 'Comments and engagement visibility',
        description: 'Comment permissions and engagement hiding are not configured.',
      },
      {
        title: 'Blocked, muted, and restricted accounts',
        description: 'Lumo does not have these account relationship controls yet.',
      },
      {
        title: 'Hidden words and content filters',
        description: 'Comment filtering and hidden-word rules are not implemented.',
      },
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    description: 'Choose which activity updates LUMO shows while you are using the app.',
    items: [],
  },
  {
    id: 'appearance',
    title: 'Appearance',
    description: 'Choose one of five LUMO color themes.',
    items: [
      { title: 'Obsidian', description: 'Graphite and soft silver.', available: true },
      { title: 'Light', description: 'Clean light surfaces.', available: true },
      { title: 'AMOLED', description: 'Pure black backgrounds.', available: true },
      { title: 'Forest', description: 'Deep green and sage.', available: true },
      { title: 'Sandstone', description: 'Warm stone and beige.', available: true },
    ],
  },
  {
    id: 'language',
    title: 'Language',
    description: 'Choose the language used by supported LUMO interface areas.',
    items: [
      { title: 'O‘zbekcha', description: 'Uzbek language.', available: true },
      { title: 'English', description: 'English language.', available: true },
      { title: 'Русский', description: 'Russian language.', available: true },
    ],
  },
  {
    id: 'messaging',
    title: 'Messaging',
    description: 'Control message requests, privacy, media loading, and conversations.',
    items: [],
  },
  {
    id: 'stories',
    title: 'Stories & content',
    description: 'Stories continue to expire automatically after 24 hours.',
    items: [
      {
        title: 'Story audience and hidden viewers',
        description: 'Custom story audiences and hide-from lists are not configured.',
      },
      {
        title: 'Story replies and reactions',
        description: 'Per-user story reply and reaction permissions are not configured.',
      },
      {
        title: 'Story archive',
        description: 'Stories are not archived after their 24-hour visibility period.',
      },
      {
        title: 'Feed recommendations and sensitive content',
        description: 'For You ranking uses fresh posts, visible engagement and creators you follow. Sensitive posts follow your show, blur or hide preference.',
      },
    ],
  },
  {
    id: 'data',
    title: 'Data & storage',
    description: 'Manage device cache, media quality, data exports, and account requests.',
    items: [
      {
        title: 'Automatic cache cleanup',
        description: 'Temporary image cache is cleared after each 30-day period.',
        available: true,
      },
      {
        title: 'Device storage and cache usage',
        description: 'View available device storage and the estimated LUMO cache size.',
        available: true,
      },
      {
        title: 'Media quality and data saver',
        description: 'Save data with smaller chat previews and adjustable image upload quality.',
        available: true,
      },
      {
        title: 'Data export',
        description: 'Share an authenticated JSON export of your account data.',
        available: true,
      },
      {
        title: 'Deactivate or delete account',
        description: 'Send a verified account action request to LUMO Support.',
        available: true,
      },
    ],
  },
  {
    id: 'help',
    title: 'Help & legal',
    description: 'Contact LUMO support, track requests, and manage sent reports.',
    items: [
      {
        title: 'Support center and request history',
        description: 'Send questions or report account and app issues to the LUMO support team.',
        available: true,
      },
      {
        title: 'Telegram support delivery',
        description: 'Support requests are delivered securely through the official LUMO bot.',
        available: true,
      },
      {
        title: 'Privacy and safety',
        description: 'Review what account details are shared with the support team.',
        available: true,
      },
    ],
  },
];
