# Forms

How we build forms. The longest example is the patient registration: `src/components/patients/PatientRegistrationForm.tsx` with its rules in `PatientRegistrationRules.ts` next to it.

## Which tool

| Form                                            | Use                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Several fields with rules                       | react-hook-form with a Zod schema, as below                                                |
| One or two fields in a dialog                   | `useState`, a `Label` for each field, and the same rules for errors                        |
| A long clinical entry, such as vitals or a note | Its own state and rules in a plain file, for example `src/components/nurse/vitalsEntry.ts` |

## The parts

1. **A rules file** next to the form: the Zod schema, the empty values, and a function that turns the values into the row for the database. It has no React in it, so it is easy to test.
2. **The form component**: `useForm`, the fields, and the save.
3. **A data hook** with the mutation. The form does not call Supabase itself.

```ts
// SupplierRules.ts
import { z } from 'zod';

export const supplierSchema = z.object({
  name: z.string().trim().min(1, 'Enter the name of the supplier'),
  phone: z
    .string()
    .trim()
    .refine((value) => !value || value.replace(/\D/g, '').length >= 10, {
      error: 'Enter all 10 digits, or leave it empty',
    }),
});

export type SupplierValues = z.infer<typeof supplierSchema>;

export const EMPTY_SUPPLIER: SupplierValues = { name: '', phone: '' };
```

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';

const form = useForm<SupplierValues>({
  resolver: zodResolver(supplierSchema),
  defaultValues: EMPTY_SUPPLIER,
});

return (
  <Form {...form}>
    <form noValidate onSubmit={form.handleSubmit(save)}>
      <FormField control={form.control} name="name" label="Name" required>
        {(field, controlProps) => <Input {...field} {...controlProps} />}
      </FormField>
      <FormField control={form.control} name="phone" label="Phone">
        {(field, controlProps) => <PhoneInput {...field} {...controlProps} />}
      </FormField>
      {problem && <p role="alert">{problem}</p>}
      <Button type="submit" loading={saving}>
        Save supplier
      </Button>
    </form>
  </Form>
);
```

The two blocks are an example, not a file in the repository.

## FormField

`src/components/common/FormField.tsx` draws the label, the mark for a required field, the help text and the error. It gives you two sets of props, and the control needs both:

- `field`: value, change, blur, name and ref.
- `controlProps`: `id`, `aria-describedby`, `aria-invalid` and `aria-required`. They link the label and the error to the control for a screen reader.

For a `Select`, `field.value` and `field.onChange` go on `Select`, and `controlProps` go on `SelectTrigger`. Some forms on the sign-in pages use the smaller parts in `src/components/ui/form.tsx` directly. Use `FormField` for new ones.

| Kind of answer                     | Control                                                                                                  |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Text                               | `Input`, `Textarea`                                                                                      |
| Phone number                       | `PhoneInput`. It accepts any pasted shape and shows it grouped                                           |
| Choice from up to about 12 options | `RadioGroup` for a few, else `Select`                                                                    |
| Choice from a long list            | `Combobox`                                                                                               |
| Yes or no                          | `Checkbox`                                                                                               |
| A new password                     | `PasswordInput` in `src/components/auth/AuthLayout.tsx`, with the rules in `src/utils/passwordPolicy.ts` |

## Rules for people

- **Ask only for what is needed now.** A patient can be registered with a name, an age and the sex. Put the rest behind a "more details" part, and open it when it holds an error.
- **Fill in nothing clinical by yourself.** An empty answer stays empty until someone gives it.
- **An error says what to do**: "Enter all 10 digits, or leave it empty", not "Invalid phone".
- **Show an error at its field**, and move the focus to the first one. In a dialog with its own state, `focusFirstInvalid` in `src/components/nurse/focusFirstInvalid.ts` does that.
- **The button says what happens**: "Save supplier", not "Submit". While it works, use `loading`; it cannot be pressed twice then.
- **A failed save keeps everything that was typed.** Say that it was not saved, in the form, with `role="alert"`. A toast is only for "it worked".
- **A tap beside the dialog must not close it** when something was typed: `onInteractOutside={(event) => event.preventDefault()}` on `DialogContent`.

## Saving

- Turn the values into a row in one function, such as `toNewPatient`. Leave an empty optional field out, or send `null`. Never send an empty text.
- Check that the change reached the database before you say so. See "Writing data" in [DEVELOPMENT_STANDARDS.md](DEVELOPMENT_STANDARDS.md#writing-data).
- When two people may edit the same record, compare its version first, as `src/components/patients/EditPatientModal.tsx` does.
- The schema in the browser is for the person who types. The database and the edge functions check again.

## Testing a form

- Test the rules file on its own: what is accepted, what is refused, and the row that comes out. Compare the row with the live table with `schemaProblems` from `tests/support/schema.ts`.
- Test the form the way a person uses it: find fields by their label, type, press the button, and look for the message.
- Test one failed save: the typed text must still be there.

`src/test/frontdesk/registrationRules.test.ts` and `src/test/components/common/FormField.test.tsx` are good examples.
