import { LoadingRing } from "@/app/components/LoadingRing"

import { cn } from "@/lib/utils"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <LoadingRing
      role="status"
      aria-label="Loading"
      className={cn("size-4", className)}
      {...props}
    />
  )
}

export { Spinner }
