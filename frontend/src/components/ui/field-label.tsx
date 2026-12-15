import React from 'react';

interface FieldLabelProps {
  htmlFor?: string;
  id?: string;
  label: string;
  className: string;
}

export function FieldLabel({ htmlFor, id, label, className }: FieldLabelProps) {
  const isRequired = label.endsWith(' *');

  return (
    <label htmlFor={htmlFor} id={id} className={className}>
      {isRequired ? (
        <>
          {label.slice(0, -2)}
          <span className="ml-0.5 text-danger" aria-hidden="true">*</span>
        </>
      ) : (
        label
      )}
    </label>
  );
}
