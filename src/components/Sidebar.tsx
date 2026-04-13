import { Home, HardDrive, Folder, Star, Clock, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ScrollArea } from '@/components/ui/scroll-area'

interface SidebarProps {
  currentPath: string
  onNavigate: (path: string) => void
  favorites: string[]
  onToggleFavorite?: (path: string) => void
}

interface SidebarItem {
  name: string
  path: string
  icon: React.ReactNode
}

export function Sidebar({ currentPath, onNavigate, favorites }: SidebarProps) {
  const quickAccess: SidebarItem[] = [
    { name: 'Home', path: '/home', icon: <Home className="h-4 w-4" /> },
    { name: 'Root', path: '/', icon: <HardDrive className="h-4 w-4" /> },
    { name: 'Documents', path: '/home/Documents', icon: <Folder className="h-4 w-4" /> },
    { name: 'Downloads', path: '/home/Downloads', icon: <Folder className="h-4 w-4" /> },
    { name: 'Tmp', path: '/tmp', icon: <Clock className="h-4 w-4" /> },
  ]

  const systemLocations: SidebarItem[] = [
    { name: 'etc', path: '/etc', icon: <Folder className="h-4 w-4" /> },
    { name: 'var', path: '/var', icon: <Folder className="h-4 w-4" /> },
    { name: 'usr', path: '/usr', icon: <Folder className="h-4 w-4" /> },
    { name: 'opt', path: '/opt', icon: <Folder className="h-4 w-4" /> },
  ]

  const renderSection = (title: string, items: SidebarItem[]) => (
    <div className="mb-4">
      <div className="px-3 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        {title}
      </div>
      <div className="space-y-0.5">
        {items.map(item => (
          <button
            key={item.path}
            onClick={() => onNavigate(item.path)}
            className={cn(
              'w-full flex items-center gap-2 px-3 py-1.5 text-sm rounded-md transition-colors',
              'hover:bg-accent hover:text-accent-foreground',
              currentPath === item.path && 'bg-accent text-accent-foreground font-medium'
            )}
          >
            {item.icon}
            <span className="truncate">{item.name}</span>
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <div className="w-48 border-r bg-muted/30 flex flex-col">
      <ScrollArea className="flex-1">
        <div className="p-2">
          {renderSection('Quick Access', quickAccess)}

          {favorites.length > 0 && (
            <div className="mb-4">
              <div className="px-3 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Favorites
              </div>
              <div className="space-y-0.5">
                {favorites.map(path => (
                  <button
                    key={path}
                    onClick={() => onNavigate(path)}
                    className={cn(
                      'w-full flex items-center gap-2 px-3 py-1.5 text-sm rounded-md transition-colors',
                      'hover:bg-accent hover:text-accent-foreground',
                      currentPath === path && 'bg-accent text-accent-foreground font-medium'
                    )}
                  >
                    <Star className="h-4 w-4 text-yellow-500" />
                    <span className="truncate">{path.split('/').pop() || path}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {renderSection('System', systemLocations)}
        </div>
      </ScrollArea>
    </div>
  )
}
