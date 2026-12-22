import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuardGuard } from '@services/seguridad/auth-guard.guard';
import type { UserComponent } from './user/user.component';

const routes: Routes = [
  {
    path: 'security/rules',
    loadComponent: () => import('./rule/rule.component').then(m => m.RuleComponent),
    canActivate: [AuthGuardGuard],
  },
  {
    path: 'security/role',
    loadComponent: () => import('./role/role.component').then(m => m.RoleComponent),
    canActivate: [AuthGuardGuard],
  },
  {
    path: 'security/profile',
    loadComponent: () => import('./profile/profile.component').then(m => m.ProfileComponent),
    canActivate: [AuthGuardGuard],
  },
  {
    path: 'security/user',
    loadComponent: () => import('./user/user.component').then(m => m.UserComponent),
    canActivate: [AuthGuardGuard],
    canDeactivate: [(component: UserComponent) => component.canDeactivate()],
  },
  {
    path: 'security/user/:id',
    loadComponent: () => import('./user/user.component').then(m => m.UserComponent),
    canActivate: [AuthGuardGuard],
    canDeactivate: [(component: UserComponent) => component.canDeactivate()],
  },
  {
    path: 'security/user-list',
    loadComponent: () => import('./user-list/user-list.component').then(m => m.UserListComponent),
    canActivate: [AuthGuardGuard],
  }
];


@NgModule({
  imports: [RouterModule.forChild(routes)],
})
export class SecurityModule { }
