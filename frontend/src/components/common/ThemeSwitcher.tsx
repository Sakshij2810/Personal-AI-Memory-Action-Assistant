import { FiMoon, FiSun } from "react-icons/fi";
import { useTheme } from "../../contexts/ThemeContext";

interface ThemeSwitcherProps {
  collapsed?: boolean;
}

const ThemeSwitcher = ({ collapsed = false }: ThemeSwitcherProps) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={`Switch to ${isDark ? "light" : "dark"} mode`}
      aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors theme-text-secondary theme-hover cursor-pointer ${
        collapsed ? "justify-center px-0" : ""
      }`}
    >
      {isDark ? (
        <FiSun size={16} className="shrink-0" />
      ) : (
        <FiMoon size={16} className="shrink-0" />
      )}

      {!collapsed && (
        <span className="whitespace-nowrap">
          {isDark ? "Light Mode" : "Dark Mode"}
        </span>
      )}
    </button>
  );
};

export default ThemeSwitcher;
