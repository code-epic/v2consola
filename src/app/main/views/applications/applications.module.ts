import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';

import { AuthGuardGuard } from '@services/seguridad/auth-guard.guard';

const routes: Routes = [
  {
    path: 'applications/list',
    loadComponent: () => import('./list/list.component').then(m => m.ListComponent),
    canActivate: [AuthGuardGuard],
  },
  {
    path: 'applications/install',
    loadComponent: () => import('./install/install.component').then(m => m.InstallComponent),
    canActivate: [AuthGuardGuard],
  },
  {
    path: 'applications/menu',
    loadComponent: () => import('./menu/menu.component').then(m => m.MenuComponent),
    canActivate: [AuthGuardGuard],
  },
  {
    path: 'applications/terminal',
    loadComponent: () => import('./terminal/terminal.component').then(m => m.TerminalComponent),
  },
  {
    path: 'applications/conciliation',
    loadComponent: () => import('./conciliation/conciliation.component').then(m => m.ConciliationComponent),
    canActivate: [AuthGuardGuard],
  },
  {
    path: 'applications/sms',
    loadComponent: () => import('./text-messaging/text-messaging.component').then(m => m.TextMessagingComponent),
    canActivate: [AuthGuardGuard],
  }
];


@NgModule({
  declarations: [],
  imports: [RouterModule.forChild(routes)],
  providers: [provideCharts(withDefaultRegisterables())],
})
export class ApplicationsModule { }
