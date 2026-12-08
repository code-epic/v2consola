import { NgModule } from '@angular/core';

import { FeatherIconDirective } from '@core/directives/core-feather-icons/core-feather-icons';
import { RippleEffectDirective } from '@core/directives/core-ripple-effect/core-ripple-effect.directive';
import {
  SandraFormPrivilegeDirective,
  SandraPrivilegeDirective,
} from '@core/directives/sandra-privilege.directive';

@NgModule({
  imports: [
    RippleEffectDirective,
    FeatherIconDirective,
    SandraPrivilegeDirective,
    SandraFormPrivilegeDirective,
  ],
  exports: [
    RippleEffectDirective,
    FeatherIconDirective,
    SandraPrivilegeDirective,
    SandraFormPrivilegeDirective,
  ]
})
export class CoreDirectivesModule {}
