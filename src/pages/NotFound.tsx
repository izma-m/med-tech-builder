import { Link, useLocation } from "react-router-dom";

const NotFound = () => {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-md text-center">
        <h1 className="font-accent text-4xl font-semibold">This page isn't here</h1>
        <p className="mt-3 text-muted-foreground">
          Nothing lives at <code className="font-mono text-sm">{pathname}</code>. It may have moved when the app was reorganised.
        </p>
        <Link to="/app" className="mt-6 inline-block rounded-full bg-primary px-5 py-2.5 font-semibold text-primary-foreground">
          Go to your dashboard
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
