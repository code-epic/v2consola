import { NgModule } from '@angular/core';
import { IMAGE_CONFIG } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { Route, RouterModule, Routes, UrlSegment } from '@angular/router';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';




//import { HttpClientModule } from '@angular/common/http';
import { NgSelectModule } from '@ng-select/ng-select';

import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptors, withInterceptorsFromDi } from '@angular/common/http';
import { zoneInterceptor } from '@services/seguridad/zone-interceptor';

import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';


import { CoreModule } from '@core/core.module';
import { CoreCommonModule } from '@core/common.module';
import { CoreSidebarModule, CoreThemeCustomizerModule } from '@core/components';

import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { coreConfig } from 'app/app-config';

import { AppComponent } from 'app/app.component';
import { LayoutModule } from 'app/layout/layout.module';
import { HomeModule } from './main/home/home.module';


// Recaptcha V3
import { RECAPTCHA_V3_SITE_KEY, RecaptchaV3Module } from 'ng-recaptcha';
import { environment } from 'environments/environment';
import { AuthInterceptorService } from '@services/seguridad/auth-interceptor.service';
import { SharedModule } from './main/license-bunker/shared.module';
import { PushService } from '@services/seguridad/push.service';
import { ErrorModalModule } from './layout/components/error-modal/error-modal.module';

const matchPrefix = (prefix: string) => (_route: Route, segments: UrlSegment[]) =>
  segments[0]?.path === prefix;

const appRoutes: Routes = [
  {
    path: '',
    loadChildren: () => import('./main/pages/pages.module').then(m => m.PagesModule),
  },
  {
    path: 'communication/forums',
    loadChildren: () => import('./main/views/communication/communication.module').then(m => m.CommunicationModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('networks')],
    loadChildren: () => import('./main/views/networks/networks.module').then(m => m.NetworksModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('applications')],
    loadChildren: () => import('./main/views/applications/applications.module').then(m => m.ApplicationsModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('options')],
    loadChildren: () => import('./main/views/options/options.module').then(m => m.OptionsModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('security')],
    loadChildren: () => import('./main/views/security/security.module').then(m => m.SecurityModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('tools')],
    loadChildren: () => import('./main/views/tools/tools.module').then(m => m.ToolsModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('task')],
    loadChildren: () => import('./main/views/task/task.module').then(m => m.TaskModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('investigation')],
    loadChildren: () => import('./main/views/investigation/investigation.module').then(m => m.InvestigationModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('github')],
    loadChildren: () => import('./main/views/github/github.module').then(m => m.GithubModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('boveda')],
    loadChildren: () => import('./main/views/boveda/boveda.module').then(m => m.BovedaModule),
  },
  {
    path: '',
    canMatch: [matchPrefix('soporte')],
    loadChildren: () => import('./main/views/soporte/soporte.module').then(m => m.SoporteModule),
  },
  {
    path: '**',
    redirectTo: '/miscellaneous/error' //Error 404 - Page not found
  }
];


@NgModule({
    imports: [
        BrowserModule,
        BrowserAnimationsModule,
        RouterModule.forRoot(appRoutes, {
            scrollPositionRestoration: 'enabled',
            useHash: true
        }),
        TranslateModule.forRoot(),
        RecaptchaV3Module,
        NgbModule,
        CoreModule.forRoot(coreConfig),
        CoreCommonModule,
        CoreSidebarModule,
        CoreThemeCustomizerModule,
        LayoutModule,
        HomeModule,
        ErrorModalModule,
        FormsModule,
        ReactiveFormsModule,
        NgSelectModule,
        SharedModule
    ],
    schemas: [NO_ERRORS_SCHEMA, CUSTOM_ELEMENTS_SCHEMA],
    providers: [
        {
            provide: RECAPTCHA_V3_SITE_KEY,
            useValue: environment.recaptcha.siteKey,
        },
        {
            provide: HTTP_INTERCEPTORS,
            useClass: AuthInterceptorService,
            multi: true
        },
        {
            provide: IMAGE_CONFIG,
            useValue: {
              disableImageSizeWarning: true, 
              disableImageLazyLoadWarning: true
            }
        },
        PushService,
        provideHttpClient(withInterceptorsFromDi(), withInterceptors([zoneInterceptor])),
    ] })
export class AppModule { }
