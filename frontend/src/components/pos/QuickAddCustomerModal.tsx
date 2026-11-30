'use client';

import React, { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface QuickAddCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (data: { name: string; phone: string }) => Promise<void>;
}

export function QuickAddCustomerModal({
  isOpen,
  onClose,
  onCreate,
}: QuickAddCustomerModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<{ name?: string; phone?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setPhone('');
      setErrors({});
    }
  }, [isOpen]);

  const validateName = (val: string): string | undefined => {
    const trimmed = val.trim();
    if (trimmed.length < 2 || trimmed.length > 30) {
      return 'Customer name must be between 2 and 30 characters.';
    }
    if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) {
      return 'Use letters, spaces, dots, hyphens, or apostrophes only.';
    }
    return undefined;
  };

  const validatePhone = (val: string): string | undefined => {
    const digits = val.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      return 'Enter a valid 10-digit mobile number starting with 6–9.';
    }
    return undefined;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameErr = validateName(name);
    const phoneErr = validatePhone(phone);
    if (nameErr || phoneErr) {
      setErrors({ name: nameErr, phone: phoneErr });
      return;
    }

    try {
      setSaving(true);
      setErrors({});
      await onCreate({ name: name.trim(), phone: phone.replace(/\D/g, '') });
      onClose();
    } catch (err: any) {
      setErrors({ form: err.message || 'Could not add customer' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Quick Add Customer" maxWidth="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        {errors.form && (
          <div className="p-2.5 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger">
            {errors.form}
          </div>
        )}
        <Input
          label="Customer Name *"
          placeholder="e.g. Meera Krishnan"
          maxLength={30}
          value={name}
          onChange={(e) => {
            const val = e.target.value.replace(/[^a-zA-Z\s.'-]/g, '').slice(0, 30);
            setName(val);
            setErrors((prev) => ({ ...prev, name: val.trim() ? validateName(val) : undefined, form: undefined }));
          }}
          error={errors.name}
          autoFocus
        />
        <Input
          label="Phone Number *"
          type="tel"
          inputMode="numeric"
          maxLength={10}
          placeholder="Enter mobile number"
          value={phone}
          onChange={(e) => {
            const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
            setPhone(digitsOnly);
            setErrors((prev) => ({ ...prev, phone: digitsOnly ? validatePhone(digitsOnly) : undefined, form: undefined }));
          }}
          error={errors.phone}
        />
        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <Button type="button" variant="secondary" onClick={onClose} className="min-h-[44px]">
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving} className="min-h-[44px]">
            Save Customer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
