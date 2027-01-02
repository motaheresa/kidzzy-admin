import { useState } from 'react';
import { CheckIcon, CopyIcon, PlusIcon } from 'lucide-react';
import { Alert, Button, ConfirmDialog, FormField } from '@/components/ui';
import { useCreateIntegrationKey } from '../hooks/useIntegrationKeys';

/**
 * Creates an integration key (SCRUM-90) and shows it ONCE, with a copy button and a warning: only
 * its hash is stored, so nobody can show it again. Closing the dialog forgets it.
 */
export function CreateIntegrationKeyButton() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [copied, setCopied] = useState(false);
  const create = useCreateIntegrationKey();
  const key = create.data?.key;

  async function copy() {
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      setCopied(true);
    } catch {
      setCopied(false); // no clipboard access: the key stays visible to copy by hand
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          create.reset();
          setName('');
          setCopied(false);
        }
      }}
      trigger={
        <Button>
          <PlusIcon aria-hidden="true" />
          مفتاح جديد
        </Button>
      }
      title={key ? 'انسخ المفتاح دلوقتي' : 'مفتاح ربط جديد'}
      description={
        key
          ? 'مش هتقدر تشوفه تاني بعد ما تقفل الرسالة دي. حطه في إعدادات المهمة المجدولة.'
          : 'المفتاح ده بيخلي المهمة المجدولة تبعت تقييمات الحصص. مش بيفتح أي حاجة تانية.'
      }
      confirmLabel={key ? 'تمام' : 'اعمل المفتاح'}
      busy={create.isPending}
      onConfirm={() => {
        if (key) setOpen(false);
        else if (name.trim()) create.mutate(name.trim());
      }}
    >
      {key ? (
        <div className="flex flex-col gap-3">
          <Alert variant="warning">
            المفتاح بيتعرض مرة واحدة بس. لو ضاع اعمل واحد جديد والغي القديم.
          </Alert>
          <div className="flex items-center gap-2">
            <code
              dir="ltr"
              className="flex-1 rounded-md bg-muted px-3 py-2.5 text-start font-mono text-sm break-all select-all"
            >
              {key}
            </code>
            <Button variant="outline" onClick={() => void copy()}>
              {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
              {copied ? 'اتنسخ' : 'نسخ'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <FormField
            label="اسم المفتاح"
            placeholder="تقييمات الليل"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={create.error?.fieldErrors.name}
            maxLength={100}
            required
          />
          {create.isError && !create.error.fieldErrors.name && (
            <Alert variant="danger">{create.error.message}</Alert>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}
