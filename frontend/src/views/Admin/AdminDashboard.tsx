import { useState } from "react";
import {
  FiUsers,
  FiImage,
  FiHardDrive,
  FiMusic,
  FiVideo,
  FiFileText,
  FiSearch,
  FiChevronLeft,
  FiChevronRight,
  FiRefreshCw,
  FiShield,
} from "react-icons/fi";
import {
  useAdminOverview,
  useAdminUsers,
} from "../../hooks/useAdmin";

const formatBytes = (value: string | number) => {
  const bytes = Number(value);

  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
};

const StatCard = ({
  label,
  value,
  icon: Icon,
  description,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  description?: string;
}) => (
  <div className="theme-surface border theme-border rounded-2xl p-5">
    <div className="flex items-center justify-between mb-4">
      <p className="text-sm theme-text-secondary">{label}</p>
      <div className="w-9 h-9 rounded-xl theme-bg-tertiary flex items-center justify-center">
        <Icon size={18} className="theme-text-secondary" />
      </div>
    </div>
    <p className="text-2xl font-bold theme-text">{value}</p>
    {description && (
      <p className="text-xs theme-text-muted mt-2">{description}</p>
    )}
  </div>
);

const AdminDashboard = () => {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const overviewQuery = useAdminOverview();
  const usersQuery = useAdminUsers(page, 10, search);

  const overview = overviewQuery.data?.overview;
  const users = usersQuery.data?.users ?? [];
  const pagination = usersQuery.data?.pagination;

  const storage = overview?.storage;
  const betaPercentage = overview?.users.betaLimit
    ? Math.min(
        100,
        (overview.users.registered / overview.users.betaLimit) * 100,
      )
    : 0;

  return (
    <div className="min-h-screen theme-bg-secondary p-5 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <FiShield className="theme-text-secondary" />
            <span className="text-xs font-semibold uppercase tracking-widest theme-text-muted">
              Administration
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold theme-text">
            Admin Dashboard
          </h1>
          <p className="text-sm theme-text-secondary mt-1">
            Platform usage, beta registrations and storage monitoring.
          </p>
        </div>

        <button
          onClick={() => {
            void overviewQuery.refetch();
            void usersQuery.refetch();
          }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl border theme-border theme-surface theme-text text-sm hover:opacity-80"
        >
          <FiRefreshCw size={15} />
          Refresh
        </button>
      </div>

      {(overviewQuery.isLoading || usersQuery.isLoading) && (
        <div className="text-sm theme-text-secondary py-4">
          Loading administration data...
        </div>
      )}

      {overviewQuery.isError && (
        <div className="p-4 rounded-xl border border-red-500/30 text-red-500 mb-6">
          Unable to load admin overview. Check your admin session and backend.
        </div>
      )}

      {overview && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
            <StatCard
              label="Registered Users"
              value={overview.users.registered}
              icon={FiUsers}
              description={`${overview.users.remainingSlots} beta slots remaining`}
            />
            <StatCard
              label="Total Media"
              value={overview.media.total}
              icon={FiImage}
              description={`${overview.media.uploaded} uploaded · ${overview.media.failed} failed`}
            />
            <StatCard
              label="Actual Storage"
              value={formatBytes(storage?.actualStoredBytes ?? "0")}
              icon={FiHardDrive}
              description="Original and generated files"
            />
            <StatCard
              label="Pending Reservations"
              value={formatBytes(storage?.pendingReservationBytes ?? "0")}
              icon={FiRefreshCw}
              description={`${storage?.pendingReservations ?? 0} pending reservations`}
            />
          </div>

          <div className="theme-surface border theme-border rounded-2xl p-5 mb-8">
            <div className="flex justify-between items-center gap-3 mb-3">
              <h2 className="font-semibold theme-text">Beta Registration Capacity</h2>
              <span className="text-sm theme-text-secondary">
                {overview.users.registered} / {overview.users.betaLimit}
              </span>
            </div>
            <div className="w-full h-3 rounded-full theme-bg-tertiary overflow-hidden">
              <div
                className="h-full theme-accent rounded-full transition-all"
                style={{ width: `${betaPercentage}%` }}
              />
            </div>
            <p className="text-xs theme-text-muted mt-2">
              {betaPercentage.toFixed(1)}% of beta capacity used
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-8">
            <section className="theme-surface border theme-border rounded-2xl p-5">
              <h2 className="font-semibold theme-text mb-5">
                Media Breakdown
              </h2>
              <div className="grid grid-cols-2 gap-5">
                {[
                  { label: "Images", value: overview.media.images, icon: FiImage },
                  { label: "Audio", value: overview.media.audio, icon: FiMusic },
                  { label: "Video", value: overview.media.video, icon: FiVideo },
                  { label: "Documents", value: overview.media.documents, icon: FiFileText },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl theme-bg-tertiary flex items-center justify-center">
                        <Icon size={18} className="theme-text-secondary" />
                      </div>
                      <div>
                        <p className="text-lg font-bold theme-text">
                          {item.value}
                        </p>
                        <p className="text-xs theme-text-muted">
                          {item.label}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="theme-surface border theme-border rounded-2xl p-5">
              <h2 className="font-semibold theme-text mb-5">
                Storage Breakdown
              </h2>
              <div className="space-y-4">
                {[
                  ["Original Files", storage?.originalBytes],
                  ["Generated Files", storage?.generatedBytes],
                  ["Actual Stored", storage?.actualStoredBytes],
                  ["Pending Reservations", storage?.pendingReservationBytes],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="theme-text-secondary">{label}</span>
                    <span className="font-semibold theme-text">
                      {formatBytes(value ?? "0")}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      <section className="theme-surface border theme-border rounded-2xl overflow-hidden">
        <div className="p-5 border-b theme-border flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold theme-text">Registered Users</h2>
            <p className="text-xs theme-text-muted mt-1">
              User accounts and their storage consumption
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <FiSearch
              className="absolute left-3 top-1/2 -translate-y-1/2 theme-text-muted"
              size={15}
            />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search name or email..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border theme-border theme-bg-secondary theme-text text-sm outline-none"
            />
          </div>
        </div>

        {usersQuery.isError ? (
          <p className="p-6 text-sm text-red-500">
            Unable to load users. Please refresh.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="theme-bg-tertiary theme-text-secondary">
                  <tr>
                    <th className="p-4 font-medium">User</th>
                    <th className="p-4 font-medium">Joined</th>
                    <th className="p-4 font-medium">Media</th>
                    <th className="p-4 font-medium">Original Storage</th>
                    <th className="p-4 font-medium">Generated Storage</th>
                    <th className="p-4 font-medium">Total Storage</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id} className="border-t theme-border">
                      <td className="p-4">
                        <p className="font-medium theme-text">
                          {user.display_name || "Unnamed user"}
                        </p>
                        <p className="text-xs theme-text-muted mt-1">
                          {user.email || "No email"}
                        </p>
                      </td>
                      <td className="p-4 theme-text-secondary whitespace-nowrap">
                        {user.created_at
                          ? new Date(user.created_at).toLocaleDateString()
                          : "—"}
                      </td>
                      <td className="p-4 theme-text">{user.media_count}</td>
                      <td className="p-4 theme-text-secondary whitespace-nowrap">
                        {formatBytes(user.original_storage_bytes)}
                      </td>
                      <td className="p-4 theme-text-secondary whitespace-nowrap">
                        {formatBytes(user.generated_storage_bytes)}
                      </td>
                      <td className="p-4 font-semibold theme-text whitespace-nowrap">
                        {formatBytes(user.actual_stored_bytes)}
                      </td>
                    </tr>
                  ))}

                  {users.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="p-8 text-center theme-text-muted"
                      >
                        No users found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 border-t theme-border flex justify-between items-center gap-3">
              <p className="text-xs theme-text-muted">
                {pagination?.total ?? 0} users · Page {pagination?.page ?? 1} of{" "}
                {pagination?.totalPages ?? 0}
              </p>
              <div className="flex gap-2">
                <button
                  disabled={!pagination || pagination.page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                  className="p-2 rounded-lg border theme-border theme-text disabled:opacity-30"
                >
                  <FiChevronLeft size={16} />
                </button>
                <button
                  disabled={!pagination || pagination.page >= pagination.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="p-2 rounded-lg border theme-border theme-text disabled:opacity-30"
                >
                  <FiChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

export default AdminDashboard;
