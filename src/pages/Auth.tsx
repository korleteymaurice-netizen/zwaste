import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Briefcase, Home } from 'lucide-react';
import { currentUser, isRemoteEnabled, remoteAuth, signInLocal, signUpLocal, useDb } from '../data/store';
import { validateFullName, validatePhone } from '../domain/validation';
import type { Role } from '../domain/types';
import { Button, Card, Field, Notice, TextInput } from '../components/ui';
import { PageContainer, PageHeading } from '../components/layout';

const PROTOTYPE_NOTE =
  'This build keeps accounts on this device for demonstration. Production sign-in uses Amazon Cognito through Amplify Auth, with email verification and password recovery. Those are not active in this build.';

const PASSWORD_RULE = 'At least 10 characters, with an uppercase letter, a lowercase letter and a number.';

/** Mirrors the Cognito password policy in amplify/backend.ts. The server enforces it too. */
function passwordProblem(password: string): string | null {
  if (password.length < 10) return 'Use at least 10 characters.';
  if (!/[A-Z]/.test(password)) return 'Include an uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Include a lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Include a number.';
  return null;
}

function destinationFor(role: Role) {
  return role === 'collector' ? '/collector' : '/find';
}

export function SignUpPage() {
  const db = useDb();
  const navigate = useNavigate();
  const user = currentUser(db);
  const [role, setRole] = useState<Role>('resident');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={destinationFor(user.role)} replace />;

  function finish() {
    navigate(role === 'collector' ? '/collector/profile' : '/find', { replace: true, state: { welcome: true } });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!isRemoteEnabled()) {
      const result = signUpLocal({ email, fullName, phone, role });
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      finish();
      return;
    }
    if (step === 'confirm') {
      setBusy(true);
      const confirmed = await remoteAuth.confirmSignUp(email, code);
      if (!confirmed.ok) {
        setBusy(false);
        setFormError(confirmed.error);
        return;
      }
      const signedIn = await remoteAuth.signIn(email, password);
      setBusy(false);
      if (!signedIn.ok) {
        setFormError(signedIn.error);
        return;
      }
      finish();
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setFormError(problem);
      return;
    }
    setBusy(true);
    const created = await remoteAuth.signUp({ email, password, fullName, phone, role });
    if (!created.ok) {
      setBusy(false);
      setFormError(created.error);
      return;
    }
    if (created.value.needsConfirmation) {
      setBusy(false);
      setStep('confirm');
      return;
    }
    const signedIn = await remoteAuth.signIn(email, password);
    setBusy(false);
    if (!signedIn.ok) {
      setFormError(signedIn.error);
      return;
    }
    finish();
  }

  if (isRemoteEnabled() && step === 'confirm') {
    return (
      <PageContainer className="max-w-md">
        <PageHeading eyebrow="Check your email" title="Confirm your address">
          We sent a verification code to {email}. Enter it to finish creating your account.
        </PageHeading>
        <Card className="p-6">
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            <Field label="Verification code" error={formError ?? undefined}>
              {({ id, describedBy, invalid }) => (
                <TextInput id={id} inputMode="numeric" autoComplete="one-time-code" aria-describedby={describedBy} invalid={invalid} value={code} onChange={(e) => { setCode(e.target.value); setFormError(null); }} />
              )}
            </Field>
            <Button type="submit" disabled={busy}>Confirm and continue</Button>
          </form>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="max-w-2xl">
      <PageHeading eyebrow="Create your account" title="Join zwaste">
        Choose how you are joining. You can always sign in again later.
      </PageHeading>
      <form onSubmit={submit} noValidate className="flex flex-col gap-8">
        <fieldset>
          <legend className="mb-3 text-sm font-medium text-charcoal">I am joining as</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              { value: 'resident', title: 'A resident or business', body: 'Find collectors and request collections.', icon: Home },
              { value: 'collector', title: 'A waste collector', body: 'List services, set prices and manage requests.', icon: Briefcase },
            ] as const).map((opt) => {
              const selected = role === opt.value;
              const Icon = opt.icon;
              return (
                <label
                  key={opt.value}
                  className={`flex cursor-pointer gap-3 rounded-[var(--radius-md)] border p-4 transition-colors ${
                    selected ? 'border-forest bg-muted-green' : 'border-border bg-paper hover:border-forest/50'
                  }`}
                >
                  <input type="radio" name="role" value={opt.value} checked={selected} onChange={() => setRole(opt.value)} className="mt-1 accent-forest" />
                  <span>
                    <span className="flex items-center gap-2 font-medium text-charcoal">
                      <Icon size={18} aria-hidden="true" className="text-forest" />
                      {opt.title}
                    </span>
                    <span className="mt-1 block text-sm text-muted-text">{opt.body}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <Field label={role === 'collector' ? 'Your full name (contact person)' : 'Full name'}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={fullName} autoComplete="name" onChange={(e) => setFullName(e.target.value)} />
          )}
        </Field>
        <Field label="Email">
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} type="email" aria-describedby={describedBy} invalid={invalid} value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
          )}
        </Field>
        <Field label="Phone number" hint="Ghanaian mobile or landline, for example 024 123 4567 or +233 24 123 4567.">
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} type="tel" aria-describedby={describedBy} invalid={invalid} value={phone} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />
          )}
        </Field>
        {isRemoteEnabled() && (
          <Field label="Password" hint={PASSWORD_RULE}>
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} type="password" aria-describedby={describedBy} invalid={invalid} value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
            )}
          </Field>
        )}

        {formError && <Notice tone="error">{formError}</Notice>}
        {!isRemoteEnabled() && <Notice tone="warning">{PROTOTYPE_NOTE}</Notice>}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-text">
            Already have an account? <Link to="/sign-in" className="font-medium text-forest underline underline-offset-4">Sign in</Link>
          </p>
          <Button type="submit" className="sm:min-w-44" disabled={busy}>Create account</Button>
        </div>
      </form>
    </PageContainer>
  );
}

/** Signed in with Cognito but no profile yet (for example, the sign-up step was interrupted). */
function CompleteProfileForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const [role, setRole] = useState<Role>('resident');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const nameError = validateFullName(fullName);
    if (nameError) return setError(nameError);
    const phoneError = validatePhone(phone);
    if (phoneError) return setError(phoneError);
    setBusy(true);
    const result = await remoteAuth.completeProfile(role, fullName, phone);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    const from = (location.state as { from?: string } | null)?.from;
    navigate(from ?? destinationFor(role), { replace: true });
  }

  return (
    <PageContainer className="max-w-md">
      <PageHeading eyebrow="One more step" title="Finish your profile">
        Your account is confirmed. Tell us how you are using zwaste.
      </PageHeading>
      <Card className="p-6">
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <fieldset>
            <legend className="mb-3 text-sm font-medium text-charcoal">I am</legend>
            <div className="grid gap-3">
              {(['resident', 'collector'] as const).map((value) => (
                <label key={value} className="flex cursor-pointer items-center gap-3 text-charcoal">
                  <input type="radio" name="profile-role" value={value} checked={role === value} onChange={() => setRole(value)} className="accent-forest" />
                  {value === 'collector' ? 'A waste collector' : 'A resident or business'}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Full name">
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={fullName} autoComplete="name" onChange={(e) => { setFullName(e.target.value); setError(null); }} />
            )}
          </Field>
          <Field label="Phone number">
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} type="tel" aria-describedby={describedBy} invalid={invalid} value={phone} autoComplete="tel" onChange={(e) => { setPhone(e.target.value); setError(null); }} />
            )}
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" disabled={busy}>Save and continue</Button>
        </form>
      </Card>
    </PageContainer>
  );
}

export function SignInPage() {
  const db = useDb();
  const navigate = useNavigate();
  const location = useLocation();
  const user = currentUser(db);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  // 'signin' | 'confirm' (unverified account) | 'forgot' (request code) | 'reset' (enter code and new password)
  const [step, setStep] = useState<'signin' | 'confirm' | 'forgot' | 'reset'>('signin');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={destinationFor(user.role)} replace />;
  if (isRemoteEnabled() && remoteAuth.needsProfile()) return <CompleteProfileForm />;

  function goBack(role: Role | undefined) {
    const from = (location.state as { from?: string } | null)?.from;
    navigate(from ?? destinationFor(role ?? 'resident'), { replace: true });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!isRemoteEnabled()) {
      const result = signInLocal(email);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      goBack(result.value.role);
      return;
    }

    if (step === 'forgot') {
      setBusy(true);
      const sent = await remoteAuth.resetPassword(email);
      setBusy(false);
      if (!sent.ok) return setError(sent.error);
      setStep('reset');
      setNotice('We sent a reset code to your email.');
      return;
    }
    if (step === 'reset') {
      setBusy(true);
      const reset = await remoteAuth.confirmResetPassword(email, code, newPassword);
      if (!reset.ok) {
        setBusy(false);
        return setError(reset.error);
      }
      const signedIn = await remoteAuth.signIn(email, newPassword);
      setBusy(false);
      if (!signedIn.ok) {
        setStep('signin');
        return setNotice('Your password was changed. Sign in with your new password.');
      }
      return goBack(undefined);
    }
    if (step === 'confirm') {
      setBusy(true);
      const confirmed = await remoteAuth.confirmSignUp(email, code);
      if (!confirmed.ok) {
        setBusy(false);
        return setError(confirmed.error);
      }
      setStep('signin');
      setNotice('Your email is confirmed. Sign in to continue.');
      setBusy(false);
      return;
    }

    setBusy(true);
    const result = await remoteAuth.signIn(email, password);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    if (result.value.needsConfirmation) {
      setStep('confirm');
      setNotice('Enter the verification code we sent to your email to finish setting up this account.');
      return;
    }
    goBack(undefined);
  }

  const remote = isRemoteEnabled();
  const heading =
    step === 'forgot' ? 'Reset your password' : step === 'reset' ? 'Choose a new password' : step === 'confirm' ? 'Confirm your email' : 'Sign in';

  return (
    <PageContainer className="max-w-md">
      <PageHeading eyebrow="Welcome back" title={heading} />
      <Card className="p-6">
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          {(step === 'signin' || step === 'forgot' || step === 'confirm' || step === 'reset') && (
            <Field label="Email" error={step === 'signin' || step === 'forgot' ? error ?? undefined : undefined}>
              {({ id, describedBy, invalid }) => (
                <TextInput id={id} type="email" aria-describedby={describedBy} invalid={invalid} value={email} autoComplete="email" disabled={step === 'reset' || step === 'confirm'} onChange={(e) => { setEmail(e.target.value); setError(null); }} />
              )}
            </Field>
          )}
          {remote && step === 'signin' && (
            <>
              <Field label="Password">
                {({ id, describedBy, invalid }) => (
                  <TextInput id={id} type="password" aria-describedby={describedBy} invalid={invalid} value={password} autoComplete="current-password" onChange={(e) => { setPassword(e.target.value); setError(null); }} />
                )}
              </Field>
              <button type="button" onClick={() => { setStep('forgot'); setError(null); setNotice(null); }} className="self-start text-sm font-medium text-forest underline underline-offset-4">
                Forgot your password?
              </button>
            </>
          )}
          {remote && (step === 'confirm' || step === 'reset') && (
            <Field label="Verification code" error={error ?? undefined}>
              {({ id, describedBy, invalid }) => (
                <TextInput id={id} inputMode="numeric" autoComplete="one-time-code" aria-describedby={describedBy} invalid={invalid} value={code} onChange={(e) => { setCode(e.target.value); setError(null); }} />
              )}
            </Field>
          )}
          {remote && step === 'reset' && (
            <Field label="New password" hint={PASSWORD_RULE} error={error ?? undefined}>
              {({ id, describedBy, invalid }) => (
                <TextInput id={id} type="password" aria-describedby={describedBy} invalid={invalid} value={newPassword} autoComplete="new-password" onChange={(e) => { setNewPassword(e.target.value); setError(null); }} />
              )}
            </Field>
          )}
          {notice && <Notice tone="success">{notice}</Notice>}
          {remote && error && (step === 'confirm' || step === 'reset') && <Notice tone="error">{error}</Notice>}
          <Button type="submit" disabled={busy}>
            {step === 'forgot' ? 'Send reset code' : step === 'reset' ? 'Set new password' : step === 'confirm' ? 'Confirm email' : 'Sign in'}
          </Button>
          {remote && step !== 'signin' && (
            <button type="button" onClick={() => { setStep('signin'); setError(null); setNotice(null); }} className="self-start text-sm font-medium text-forest underline underline-offset-4">
              Back to sign in
            </button>
          )}
        </form>
      </Card>
      <p className="mt-6 text-sm text-muted-text">
        New to zwaste? <Link to="/sign-up" className="font-medium text-forest underline underline-offset-4">Create an account</Link>
      </p>
      {!remote && (
        <div className="mt-6">
          <Notice tone="warning">{PROTOTYPE_NOTE}</Notice>
        </div>
      )}
    </PageContainer>
  );
}
