import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'django_backend/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
