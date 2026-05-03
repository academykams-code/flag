import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Lock } from "lucide-react";

export function Paywall({ feature }: { feature: string }) {
  return (
    <Card className="p-8 panel-glass max-w-md mx-auto text-center">
      <Lock className="h-10 w-10 text-primary mx-auto mb-3" />
      <h2 className="font-display text-xl mb-2">Subscription required</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Your trial has ended. Subscribe to keep using {feature}.
      </p>
      <Link to="/app/subscription">
        <Button className="bg-gradient-to-r from-primary to-accent">Subscribe now</Button>
      </Link>
    </Card>
  );
}
