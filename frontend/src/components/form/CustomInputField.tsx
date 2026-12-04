import type { ChangeEvent, HTMLInputTypeAttribute } from "react";

interface CustomInputFieldProps {
  label?: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  type?: HTMLInputTypeAttribute;
  className?: string;
}

const CustomInputField = ({
  label,
  value,
  placeholder,
  onChange,
  type = "text",
  className = "",
}: CustomInputFieldProps) => {
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
  };

  return (
    <div className="flex w-full flex-col gap-1">
      {label && (
        <label className="text-sm font-medium theme-text-secondary">{label}</label>
      )}

      <input
        type={type}
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        className={`w-full rounded-lg border-2 theme-border theme-surface px-2.5 py-2 text-xs theme-text shadow-[0_2px_8px_rgba(0,0,0,0.04)] outline-none transition-colors placeholder:text-neutral-400 focus:border-current ${className}`}
      />
    </div>
  );
};

export default CustomInputField;
