import { cn } from "@/lib/utils"
import { cva, type VariantProps } from "class-variance-authority"
import * as React from "react"

const radioGroupVariants = cva("flex gap-2", {
    variants: {
        orientation: {
            horizontal: "flex-row",
            vertical: "flex-col",
        },
    },
    defaultVariants: {
        orientation: "horizontal",
    },
})

interface RadioGroupProps
    extends React.HTMLAttributes<HTMLDivElement>,
        VariantProps<typeof radioGroupVariants> {
    value?: string
    onValueChange?: (value: string) => void
}

const RadioGroupContext = React.createContext<{
    value?: string
    onValueChange?: (value: string) => void
}>({})

const RadioGroup = React.forwardRef<HTMLDivElement, RadioGroupProps>(
    ({ className, orientation, value, onValueChange, ...props }, ref) => (
        <RadioGroupContext.Provider value={{ value, onValueChange }}>
            <div
                ref={ref}
                className={cn(radioGroupVariants({ orientation }), className)}
                role="radiogroup"
                {...props}
            />
        </RadioGroupContext.Provider>
    ),
)
RadioGroup.displayName = "RadioGroup"

const radioItemVariants = cva(
    "inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border px-3 py-1.5 cursor-pointer select-none",
    {
        variants: {
            checked: {
                true: "bg-primary text-primary-foreground border-primary",
                false: "bg-background text-foreground border-input hover:bg-accent hover:text-accent-foreground",
            },
        },
        defaultVariants: {
            checked: false,
        },
    },
)

interface RadioGroupItemProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    value: string
}

const RadioGroupItem = React.forwardRef<HTMLButtonElement, RadioGroupItemProps>(
    ({ className, value: itemValue, children, ...props }, ref) => {
        const { value, onValueChange } = React.useContext(RadioGroupContext)
        const checked = value === itemValue

        return (
            <button
                ref={ref}
                type="button"
                role="radio"
                aria-checked={checked}
                className={cn(radioItemVariants({ checked }), className)}
                onClick={() => onValueChange?.(itemValue)}
                {...props}
            >
                {children}
            </button>
        )
    },
)
RadioGroupItem.displayName = "RadioGroupItem"

export { RadioGroup, RadioGroupItem }
