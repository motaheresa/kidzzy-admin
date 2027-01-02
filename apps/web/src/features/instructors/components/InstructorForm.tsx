import { KeyRoundIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, ToggleGroup, ToggleGroupItem } from '@/components/ui';
import type { AppError } from '@/lib/errors';
import { generatePassword } from '../password';

export interface InstructorFormValues {
  name: string;
  /** Empty when not given. */
  email: string;
  phone: string;
  password: string;
  /** The status a new account starts in (SCRUM-89). */
  status: 'active' | 'waiting';
}

const EMAIL_OR_PHONE = 'اكتب ايميل او رقم موبايل، واحد منهم على الاقل';

/**
 * The instructor's data, for both create and edit. The values are trimmed; the caller turns
 * them into the API body. With `askPassword`, it also asks for the password (ADR-0018), with a
 * button that generates one (shown in clear text, because the admin passes it on), and whether
 * the account starts active or on the waiting list (SCRUM-89).
 *
 * The API decides what is valid and the form shows its answer under each field (AppError
 * fieldErrors, including EMAIL_TAKEN / PHONE_TAKEN). The one rule checked here first is
 * "email or phone", so the admin sees it before sending.
 */
export function InstructorForm({
  initial,
  askPassword = false,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  initial?: Partial<InstructorFormValues>;
  askPassword?: boolean;
  submitLabel: string;
  pending: boolean;
  error: AppError | null;
  onSubmit: (values: InstructorFormValues) => void;
}) {
  const [values, setValues] = useState<InstructorFormValues>({
    name: initial?.name ?? '',
    email: initial?.email ?? '',
    phone: initial?.phone ?? '',
    password: '',
    status: 'active',
  });
  const [missingLogin, setMissingLogin] = useState(false);
  const fieldErrors = error?.fieldErrors ?? {};

  const set = (field: keyof InstructorFormValues) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      password: values.password,
      status: values.status,
    };
    const noLogin = !trimmed.email && !trimmed.phone;
    setMissingLogin(noLogin);
    if (!noLogin) onSubmit(trimmed);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormField
        label="الاسم"
        name="name"
        autoComplete="off"
        required
        value={values.name}
        onChange={(e) => set('name')(e.target.value)}
        error={fieldErrors.name}
      />
      <FormField
        label="الايميل"
        name="email"
        type="email"
        dir="ltr"
        autoComplete="off"
        className="text-start"
        value={values.email}
        onChange={(e) => set('email')(e.target.value)}
        error={(missingLogin && EMAIL_OR_PHONE) || fieldErrors.email}
      />
      <FormField
        label="رقم الموبايل"
        name="phone"
        type="tel"
        dir="ltr"
        autoComplete="off"
        className="text-start"
        hint="الايميل او الموبايل هو اللي المدرس هيدخل بيه"
        value={values.phone}
        onChange={(e) => set('phone')(e.target.value)}
        error={(missingLogin && EMAIL_OR_PHONE) || fieldErrors.phone}
      />

      {askPassword && (
        <div className="flex flex-col gap-2">
          <FormField
            label="كلمة السر"
            name="password"
            type="text"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            className="text-start font-mono"
            hint="8 حروف على الاقل. ابعتها للمدرس، وهو هيدخل بيها."
            required
            value={values.password}
            onChange={(e) => set('password')(e.target.value)}
            error={fieldErrors.password}
          />
          <Button
            variant="outline"
            className="self-start"
            onClick={() => set('password')(generatePassword())}
          >
            <KeyRoundIcon aria-hidden="true" />
            اعمل كلمة سر
          </Button>
        </div>
      )}

      {askPassword && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium" aria-hidden="true">
            الحالة
          </span>
          <ToggleGroup
            type="single"
            // Radix lays a toggle group out left to right unless it is told otherwise.
            dir="rtl"
            aria-label="الحالة"
            className="self-start"
            value={values.status}
            // An empty value is a second click on the chosen one: it stays chosen.
            onValueChange={(value) => {
              if (value) set('status')(value);
            }}
          >
            <ToggleGroupItem value="active">نشط</ToggleGroupItem>
            <ToggleGroupItem value="waiting">في الانتظار</ToggleGroupItem>
          </ToggleGroup>
          {values.status === 'waiting' && (
            <p className="text-xs text-muted-foreground">
              هيقدر يسجل دخول بس مش هيشوف غير رسالة الانتظار لحد ما تفعله.
            </p>
          )}
        </div>
      )}

      {error && <Alert variant="danger">{error.message}</Alert>}

      <Button type="submit" className="self-start" loading={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
