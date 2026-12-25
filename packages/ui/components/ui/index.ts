// Existing components
export { Alert, AlertDescription, AlertTitle } from './alert';
export { Badge, badgeVariants } from './badge';
export { Button, buttonVariants } from './button';
export { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './card';
export { Input, type InputProps } from './input';
export { NumberInput, formatNumberInput, parseNumberInput, type NumberInputProps } from './number-input';
export {
    PasswordInput,
    passwordRequirements,
    type PasswordInputProps,
    type PasswordRequirement,
} from './password-input';
export { FileInput, formatFileSize, type FileInputProps } from './file-input';
export { ColorInput, normalizeHex, type ColorInputProps } from './color-input';
export { Label, type LabelProps } from './label';
export { Separator, type SeparatorProps } from './separator';
export { Switch } from './switch';
export { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';
export { Textarea, type TextareaProps } from './textarea';
export { Toaster, type ToasterProps } from './toaster';
export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';

// New components
export { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from './accordion';

export {
    AlertDialog,
    AlertDialogPortal,
    AlertDialogOverlay,
    AlertDialogTrigger,
    AlertDialogContent,
    AlertDialogHeader,
    AlertDialogFooter,
    AlertDialogTitle,
    AlertDialogDescription,
    AlertDialogAction,
    AlertDialogCancel,
} from './alert-dialog';

export { AspectRatio } from './aspect-ratio';

export { Avatar, AvatarImage, AvatarFallback, AvatarGroup, type AvatarGroupProps } from './avatar';

export {
    Breadcrumb,
    BreadcrumbList,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbPage,
    BreadcrumbSeparator,
    BreadcrumbEllipsis,
} from './breadcrumb';

export { Checkbox } from './checkbox';

export { Collapsible, CollapsibleTrigger, CollapsibleContent } from './collapsible';

export {
    Command,
    CommandDialog,
    CommandInput,
    CommandList,
    CommandEmpty,
    CommandGroup,
    CommandItem,
    CommandShortcut,
    CommandSeparator,
} from './command';

export {
    ContextMenu,
    ContextMenuTrigger,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuCheckboxItem,
    ContextMenuRadioItem,
    ContextMenuLabel,
    ContextMenuSeparator,
    ContextMenuShortcut,
    ContextMenuGroup,
    ContextMenuPortal,
    ContextMenuSub,
    ContextMenuSubContent,
    ContextMenuSubTrigger,
    ContextMenuRadioGroup,
} from './context-menu';

export {
    Dialog,
    DialogPortal,
    DialogOverlay,
    DialogClose,
    DialogTrigger,
    DialogContent,
    DialogHeader,
    DialogFooter,
    DialogTitle,
    DialogDescription,
} from './dialog';

export {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuCheckboxItem,
    DropdownMenuRadioItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuGroup,
    DropdownMenuPortal,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuRadioGroup,
} from './dropdown-menu';

export { Empty, EmptyIcon, EmptyTitle, EmptyDescription, EmptyContent, type EmptyTitleProps } from './empty';

export { HoverCard, HoverCardTrigger, HoverCardContent } from './hover-card';

export {
    Menubar,
    MenubarMenu,
    MenubarTrigger,
    MenubarContent,
    MenubarItem,
    MenubarSeparator,
    MenubarLabel,
    MenubarCheckboxItem,
    MenubarRadioGroup,
    MenubarRadioItem,
    MenubarPortal,
    MenubarSubContent,
    MenubarSubTrigger,
    MenubarGroup,
    MenubarSub,
    MenubarShortcut,
} from './menubar';

export {
    navigationMenuTriggerStyle,
    NavigationMenu,
    NavigationMenuList,
    NavigationMenuItem,
    NavigationMenuContent,
    NavigationMenuTrigger,
    NavigationMenuLink,
    NavigationMenuIndicator,
    NavigationMenuViewport,
} from './navigation-menu';

export {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from './pagination';

export { Popover, PopoverTrigger, PopoverContent } from './popover';

export { Progress } from './progress';

export { RadioGroup, RadioGroupItem } from './radio-group';

export { ScrollArea, ScrollBar } from './scroll-area';

export {
    Select,
    SelectGroup,
    SelectValue,
    SelectTrigger,
    SelectContent,
    SelectLabel,
    SelectItem,
    SelectSeparator,
    SelectScrollUpButton,
    SelectScrollDownButton,
} from './select';

export {
    Sheet,
    SheetPortal,
    SheetOverlay,
    SheetTrigger,
    SheetClose,
    SheetContent,
    SheetHeader,
    SheetFooter,
    SheetSteps,
    SheetTitle,
    SheetDescription,
    type SheetStepsProps,
} from './sheet';

export { Skeleton, SkeletonRows, type SkeletonRowsProps } from './skeleton';

export { Slider, type SliderProps } from './slider';

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption } from './table';

export { Toggle, toggleVariants } from './toggle';

export { ToggleGroup, ToggleGroupItem } from './toggle-group';

// Additional components
export { Calendar, CalendarDayButton } from './calendar';

export { type CarouselApi, Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext } from './carousel';

export {
    Drawer,
    DrawerPortal,
    DrawerOverlay,
    DrawerTrigger,
    DrawerClose,
    DrawerContent,
    DrawerHeader,
    DrawerFooter,
    DrawerTitle,
    DrawerDescription,
} from './drawer';

export { useFormField, Form, FormItem, FormLabel, FormControl, FormDescription, FormMessage, FormField } from './form';

export { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from './input-otp';

export { ResizablePanelGroup, ResizablePanel, ResizableHandle } from './resizable';

export {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupAction,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInput,
    SidebarInset,
    SidebarMenu,
    SidebarMenuAction,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSkeleton,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    SidebarProvider,
    SidebarRail,
    SidebarSeparator,
    SidebarTrigger,
    useSidebar,
} from './sidebar';

// Additional v4 components
export { ButtonGroup, ButtonGroupSeparator, ButtonGroupText, buttonGroupVariants } from './button-group';

export {
    Field,
    FieldLabel,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLegend,
    FieldSeparator,
    FieldSet,
    FieldContent,
    FieldTitle,
} from './field';

export {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupText,
    InputGroupInput,
    InputGroupTextarea,
} from './input-group';

export {
    Item,
    ItemMedia,
    ItemContent,
    ItemActions,
    ItemGroup,
    ItemSeparator,
    ItemTitle,
    ItemDescription,
    ItemHeader,
    ItemFooter,
} from './item';

export { Kbd, KbdGroup } from './kbd';

// Design System v1 pieces
export { GlideMarker, useGlide, type GlideMarkerProps, type UseGlideOptions } from './glide';
export { ChoiceTile, ChoiceTiles, type ChoiceTileProps, type ChoiceTilesProps } from './choice-tiles';
export { IconTips } from './icon-tips';
export { LoadFailed, type LoadFailedProps } from './load-failed';
export { PageHeader, type PageHeaderProps } from './page-header';
export { PageSection, type PageSectionProps } from './page-section';
export { Pager, type PagerProps } from './pager';
export { SaveBar, type SaveBarProps } from './save-bar';
export { SearchField, type SearchFieldProps } from './search-field';
export { TickLine, type TickLineProps, type TickTone } from './tick-line';
export { RollingNumber, type RollingNumberProps } from './rolling-number';
export { SetupStep, SetupSteps, type SetupStepProps, type SetupStepsProps } from './setup-steps';
export { Stat, StatGroup, type StatProps } from './stat';
export { Verdict, type VerdictProps } from './verdict';
export {
    CountBadge,
    EnvName,
    LiveDot,
    PremiumMark,
    Status,
    StatusChip,
    Tag,
    type CountBadgeProps,
    type LiveDotProps,
    type PremiumMarkProps,
    type StatusChipProps,
    type StatusProps,
    type TagProps,
} from './status';
export {
    STATUS_LANGUAGE,
    statusOf,
    type StatusDomain,
    type StatusEntry,
    type StatusValue,
    type Tone,
} from './status-language';

export { Rating, type RatingIcon, type RatingProps } from './rating';
export {
    Timeline,
    TimelineDescription,
    TimelineHeader,
    TimelineItem,
    TimelineTime,
    TimelineTitle,
    type TimelineItemProps,
} from './timeline';
export { TreeView, type TreeItemState, type TreeNode, type TreeViewProps } from './tree-view';

export { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from './native-select';

export { Spinner } from './spinner';

export { VisuallyHidden, type VisuallyHiddenProps } from './visually-hidden';

// Composed components. JsonEditor is not here: it ships on its own entry, `@ottabase/ui/json-editor`.
export { ConfirmDialog, type ConfirmDialogProps, type ConfirmDialogTone } from './confirm-dialog';
export { DarkModeToggle, type DarkModeToggleProps } from './dark-mode-toggle';
export { MessageBox, type MessageBoxProps, type MessageTypes, type SkeletonType } from './message-box';
export { SplitPane, type SplitPaneProps, type SplitType } from './split-pane';
export { CopyButton, type CopyButtonProps } from './copy-button';

// Display building blocks
export {
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    dataListVariants,
    type DataListProps,
} from './data-list';
export { LoadingOverlay, type LoadingOverlayProps } from './loading-overlay';
export { Indicator, indicatorContent, type IndicatorPosition, type IndicatorProps } from './indicator';
export { Highlight, highlightChunks, type HighlightProps } from './highlight';
export { ShowMore, type ShowMoreProps } from './show-more';
export { OverflowList, fitCount, type OverflowListProps } from './overflow-list';
export { TableOfContents, type TableOfContentsItem, type TableOfContentsProps } from './table-of-contents';
export {
    DiffView,
    diffFields,
    diffLines,
    formatDiffValue,
    type DiffChangeType,
    type DiffPart,
    type DiffRecord,
    type DiffViewProps,
    type FieldChange,
    type LineChange,
} from './diff-view';

// Generic DOM/UI hooks (also on their own entry, `@ottabase/ui/hooks`)
export * from './hooks';
