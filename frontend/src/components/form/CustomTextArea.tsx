import type { ChangeEvent } from "react";

interface CustomTextAreaProps {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  rows?: number;
}

const CustomTextArea = ({
  label,
  value,
  placeholder,
  onChange,
  rows = 3,
}: CustomTextAreaProps) => {
  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
  };

  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] font-semibold theme-text-secondary uppercase tracking-wider">
        {label}
      </label>

      <textarea
        placeholder={placeholder}
        value={value}
        onChange={handleChange}
        rows={rows}
        className="theme-surface border-2 theme-border theme-text text-xs rounded-lg px-2.5 py-2 outline-none focus:border-current transition-colors placeholder:text-neutral-400 resize-none shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
      />
    </div>
  );
};

export default CustomTextArea;
