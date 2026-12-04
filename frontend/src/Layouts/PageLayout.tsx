import { Outlet } from "react-router-dom";
import type { User } from "../types/user";
import Sidebar from "../views/Dashboard/components/Sidebar";

interface PageLayoutProps {
  user: User;
}

const PageLayout = ({ user }: PageLayoutProps) => {
  return (
    <div className="flex min-h-screen theme-bg-secondary font-sans theme-text transition-colors duration-200">
      <Sidebar user={user} />
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
};

export default PageLayout;
