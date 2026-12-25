export { LoginForm, type LoginFormProps } from './LoginForm';
export { CredentialsForm, type CredentialsFormProps } from './CredentialsForm';
export { MagicLinkForm, type MagicLinkFormProps } from './MagicLinkForm';
export { RegisterForm, type RegisterFormProps, type RegisterFormData } from './RegisterForm';
export { PasswordField, PasswordLine, type PasswordFieldProps } from './PasswordField';
export { checkPassword, PASSWORD_MIN_LENGTH, type PasswordCheck } from './password-rule';
export { EmailSent, type EmailSentProps } from './EmailSent';
export { AuthLine, type AuthLineProps, type AuthLineShape } from './AuthLine';
export { SubmitButton, type SubmitButtonProps, type SubmitState } from './SubmitButton';
export {
    SocialLoginButtons,
    SocialLoginDivider,
    type SocialLoginButtonsProps,
    type SocialLoginDividerProps,
} from './SocialLoginButtons';
export type { SocialProvider } from './helpers';

// NOTE: The pure login-config helpers (getLoginConfig, getConfiguredSocialProviders,
// isCredentialsConfigured, isEmailProviderConfigured) live on the dependency-free
// `@ottabase/auth/config` subpath so backend/edge callers pull zero UI deps. This
// `./components` barrel is UI-only (rendered shadcn/lucide forms).
